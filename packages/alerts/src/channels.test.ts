import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from 'bun:test'
import { type AlertNotice, AlertWebhookSchema, type SmtpSettings } from '@vitthas/contracts'
import { SMTPServer, type SMTPServerOptions } from 'smtp-server'
import { DeliveryError, sendAlert } from './channels'

/* ส่งไปยัง HTTP และ SMTP server จริงที่เปิดในเทสต์ */

const ID = '01a2ae4a-0000-7000-8000-000000000001'
const NOTICE: AlertNotice = {
  event: 'firing',
  project: { slug: 'shop', name: 'Shop' },
  test: false,
  rule: { name: 'ของใหม่', metric: 'newError', routeId: null, route: null, threshold: 1, windowMinutes: 15 },
  incident: { start: 0, end: null, peak: 1 },
  deploys: [],
  errors: [{ title: 'Error: hi <!channel> & @everyone', fingerprint: 'f1' }],
}

let reply: () => Response
let received: { headers: Headers; body: unknown }[] = []
const http = Bun.serve({
  port: 0,
  async fetch(request) {
    received.push({ headers: request.headers, body: await request.json() })
    return reply()
  },
})

const mails: string[] = []
const startSmtp = async (options: SMTPServerOptions) => {
  const server = new SMTPServer({
    authOptional: true,
    logger: false,
    onAuth: (_login, _session, done) => done(new Error('wrong password')),
    onRcptTo: ({ address }, _session, done) =>
      address === 'gone@example.com' ? done(new Error('no such user')) : done(),
    onData: async (stream, _session, done) => {
      mails.push(await new Response(stream as unknown as ReadableStream).text())
      done()
    },
    ...options,
  })
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
  return Object.assign(server, { port: (server.server.address() as { port: number }).port })
}
let plain: Awaited<ReturnType<typeof startSmtp>>
/** ใช้ใบรับรองที่ไม่มีใครรับรอง เหมือน relay ภายในทั่วไป */
let selfSigned: Awaited<ReturnType<typeof startSmtp>>

const smtpAt = ({ port }: { port: number }, username = ''): SmtpSettings => ({
  host: '127.0.0.1',
  port,
  username,
  password: username && 'secret',
  from: 'alerts@example.com',
})

const send = (channel: 'webhook' | 'email', target: string, smtp: SmtpSettings | null = null) =>
  sendAlert({ channel, target }, ID, NOTICE, { smtp, publicUrl: undefined })

beforeAll(async () => {
  plain = await startSmtp({ disabledCommands: ['STARTTLS'] })
  selfSigned = await startSmtp({})
})
beforeEach(() => {
  received = []
  reply = () => new Response('ok')
})
afterAll(async () => {
  await http.stop(true)
  plain.close()
  selfSigned.close()
})

test('webhook ได้ JSON ตามสัญญา พร้อมรหัสที่ใช้กันการรับซ้ำ', async () => {
  await send('webhook', http.url.href)
  expect(received[0]!.headers.get('webhook-id')).toBe(ID)
  expect(AlertWebhookSchema.strict().parse(received[0]!.body)).toMatchObject({ ...NOTICE, url: null })
})

test('ห้องแชตได้เฉพาะช่องที่รับ และข้อความจากแอปเรียกทุกคนในห้องไม่ได้', async () => {
  const bodies: string[] = []
  const fetching = spyOn(globalThis, 'fetch').mockImplementation((async (_url: string, init: RequestInit) => {
    bodies.push(String(init.body))
    return new Response(null, { status: 204 })
  }) as unknown as typeof fetch)
  await send('webhook', 'https://hooks.slack.com/services/T/B/x')
  await send('webhook', 'https://discord.com/api/webhooks/1/x')
  await send('webhook', 'https://chat.googleapis.com/v1/spaces/x/messages?key=k')
  fetching.mockRestore()
  const [slack, discord, google] = bodies.map((body) => JSON.parse(body))
  expect(slack).toEqual({ text: expect.stringContaining('&lt;!channel&gt; &amp; @everyone') })
  expect(discord).toEqual({ content: expect.stringContaining('@everyone'), allowed_mentions: { parse: [] } })
  expect(google).toEqual({ text: expect.stringContaining('ของใหม่') })
})

test('ปลายทางที่ไม่รับ ส่งต่อไปที่อื่น หรือต่อไม่ได้ ถือว่าส่งไม่สำเร็จ', async () => {
  reply = () => new Response('secret detail', { status: 500 })
  await expect(send('webhook', http.url.href)).rejects.toThrow(new DeliveryError('ปลายทางตอบ HTTP 500'))
  reply = () => Response.redirect('http://127.0.0.1:8123/')
  await expect(send('webhook', http.url.href)).rejects.toThrow('ส่งต่อไปที่อยู่อื่น')
  await expect(send('webhook', 'http://127.0.0.1:1/')).rejects.toThrow('ต่อปลายทางไม่ได้')
})

test('อีเมลฉบับเดิมที่ส่งซ้ำมี Message-ID เดิม ผู้รับจึงรวมเป็นฉบับเดียวได้', async () => {
  await send('email', 'dev@example.com', smtpAt(plain))
  await send('email', 'dev@example.com', smtpAt(plain))
  const ids = mails.map((mail) => /^Message-ID: (.+)$/im.exec(mail)?.[1]?.trim())
  expect(ids).toEqual([`<${ID}@example.com>`, `<${ID}@example.com>`])
  expect(mails[0]).toContain('To: dev@example.com')
})

test('ส่งอีเมลไม่ได้บอกสาเหตุที่ผู้ใช้แก้ได้', async () => {
  await expect(send('email', 'dev@example.com')).rejects.toThrow('ต้องตั้งค่าอีเมล')
  await expect(send('email', 'gone@example.com', smtpAt(plain))).rejects.toThrow('ไม่รับที่อยู่')
  await expect(send('email', 'dev@example.com', smtpAt({ port: 1 }))).rejects.toThrow('ตรวจที่อยู่และ port')
})

test('รหัสผ่านถูกส่งเฉพาะเมื่อเข้ารหัสกับเซิร์ฟเวอร์ที่เชื่อถือได้ ส่วน relay ภายในที่ไม่ใช้รหัสผ่านยังใช้ได้', async () => {
  await expect(send('email', 'dev@example.com', smtpAt(plain, 'dev'))).rejects.toThrow('ไม่ส่งรหัสผ่าน')
  await expect(send('email', 'dev@example.com', smtpAt(selfSigned, 'dev'))).rejects.toThrow('ใบรับรอง')
  await send('email', 'dev@example.com', smtpAt(selfSigned))
})
