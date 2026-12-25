import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from 'bun:test'
import { type AlertNotice, AlertWebhookSchema, type SmtpSettings } from '@vitthas/contracts'
import { SMTPServer, type SMTPServerOptions } from 'smtp-server'
import { DeliveryError, sendAlert } from './channels'

/* Sends to real HTTP and SMTP servers started by the test */

const ID = '01a2ae4a-0000-7000-8000-000000000001'
const NOTICE: AlertNotice = {
  event: 'firing',
  project: { slug: 'shop', name: 'Shop' },
  test: false,
  rule: { name: 'New ones', metric: 'newError', routeId: null, route: null, threshold: 1, windowMinutes: 15 },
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
/** Uses a certificate nobody vouches for, like many internal relays */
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

test('a webhook gets JSON in the agreed format, with an id for dropping duplicates', async () => {
  await send('webhook', http.url.href)
  expect(received[0]!.headers.get('webhook-id')).toBe(ID)
  expect(AlertWebhookSchema.strict().parse(received[0]!.body)).toMatchObject({ ...NOTICE, url: null })
})

test('chat rooms get only the fields they accept, and text from the app cannot mention everyone', async () => {
  const bodies: string[] = []
  const fetching = spyOn(globalThis, 'fetch').mockImplementation((async (_url: string, init: RequestInit) => {
    bodies.push(init.body as string)
    return new Response(null, { status: 204 })
  }) as unknown as typeof fetch)
  await send('webhook', 'https://hooks.slack.com/services/T/B/x')
  await send('webhook', 'https://discord.com/api/webhooks/1/x')
  await send('webhook', 'https://chat.googleapis.com/v1/spaces/x/messages?key=k')
  fetching.mockRestore()
  const [slack, discord, google] = bodies.map((body) => JSON.parse(body))
  expect(slack).toEqual({ text: expect.stringContaining('&lt;!channel&gt; &amp; @everyone') })
  expect(discord).toEqual({ content: expect.stringContaining('@everyone'), allowed_mentions: { parse: [] } })
  expect(google).toEqual({ text: expect.stringContaining('New ones') })
})

test('a receiver that refuses, redirects or cannot be reached counts as a failed delivery', async () => {
  reply = () => new Response('secret detail', { status: 500 })
  await expect(send('webhook', http.url.href)).rejects.toThrow(
    new DeliveryError('The destination answered HTTP 500'),
  )
  reply = () => Response.redirect('http://127.0.0.1:8123/')
  await expect(send('webhook', http.url.href)).rejects.toThrow('redirects to another address')
  await expect(send('webhook', 'http://127.0.0.1:1/')).rejects.toThrow("Couldn't reach the destination")
})

test('sending the same email again keeps its Message-ID, so the reader can show it once', async () => {
  await send('email', 'dev@example.com', smtpAt(plain))
  await send('email', 'dev@example.com', smtpAt(plain))
  const ids = mails.map((mail) => /^Message-ID: (.+)$/im.exec(mail)?.[1]?.trim())
  expect(ids).toEqual([`<${ID}@example.com>`, `<${ID}@example.com>`])
  expect(mails[0]).toContain('To: dev@example.com')
})

test('a failed email says what the user can fix', async () => {
  await expect(send('email', 'dev@example.com')).rejects.toThrow('has to set up email')
  await expect(send('email', 'gone@example.com', smtpAt(plain))).rejects.toThrow(
    'rejected the sender or recipient',
  )
  await expect(send('email', 'dev@example.com', smtpAt({ port: 1 }))).rejects.toThrow(
    'Check the address and port',
  )
})

test('the password is sent only over encryption with a trusted server, while internal relays without a password still work', async () => {
  await expect(send('email', 'dev@example.com', smtpAt(plain, 'dev'))).rejects.toThrow(
    'the password was not sent',
  )
  await expect(send('email', 'dev@example.com', smtpAt(selfSigned, 'dev'))).rejects.toThrow('certificate')
  await send('email', 'dev@example.com', smtpAt(selfSigned))
})
