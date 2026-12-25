import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { launchTracedApp, type TracedApp } from '@vitthas/testing/traced-app'

const HOOKS = ['  middleware requestId', '  middleware onRequest hook']

const post = (body: unknown, headers = {}): RequestInit => ({
  method: 'POST',
  body: JSON.stringify(body),
  headers: { 'content-type': 'application/json', ...headers },
})
const signedIn = { authorization: 'Bearer ok' }

describe.each(['bun', 'node'] as const)('แอป Elysia บน %s', (runtime) => {
  let bank: Bun.Server<undefined>
  let app: TracedApp

  beforeAll(async () => {
    bank = Bun.serve({ port: 0, fetch: () => Response.json({ paid: true }) })
    app = await launchTracedApp(`${import.meta.dir}/app.ts`, {
      runtime,
      env: { BANK_URL: `http://127.0.0.1:${bank.port}` },
    })
  })
  afterAll(async () => {
    await app[Symbol.asyncDispose]()
    await bank.stop(true)
  })

  test.concurrent('คำขอหนึ่งครั้งเห็นทุกชั้นตามลำดับที่เดินผ่าน', async () => {
    const { body, outline, spans } = await app.request('/orders/7/pay', post({ amount: 1 }, signedIn))
    expect(JSON.parse(body)).toEqual({ id: 7, paid: true })
    // อ่าน body เร็วกว่า 1 ms ไม่ถูกส่ง จึงมีบ้างไม่มีบ้างตามจังหวะของเครื่อง
    expect(outline.filter((line) => line !== '  pipe parse body')).toEqual([
      'request POST /orders/:id/pay',
      ...HOOKS,
      '  middleware locale',
      '  pipe validate body, params',
      '  guard checkSession',
      '  guard requireMember',
      '  handler POST /orders/:id/pay',
      '    provider OrderService.pay',
      `      external GET 127.0.0.1:${bank.port}/charges/:id`,
      '  middleware addTiming',
    ])
    const natives = new Map(spans.map((span) => [span.name, span.native]))
    expect(natives.get('checkSession')).toBe('resolve')
    expect(natives.get('requireMember')).toBe('beforeHandle')
    expect(natives.get('locale')).toBe('derive')
    expect(spans.find((span) => span.layer === 'handler')!.native).toBe('route handler')
  })

  test.concurrent('method ที่จบทันทีและไม่ได้เรียกอะไรต่อไม่รบกวนหน้าจอ', async () => {
    const { outline } = await app.request('/orders/7')
    expect(outline).toContain('    provider OrderService.find')
    expect(outline.join()).not.toContain('OrderService.label')
  })

  test.concurrent('span ของคำขอบอก route สถานะ และเฟรมเวิร์ก', async () => {
    const { spans } = await app.request('/orders/7?token=secret')
    const request = spans.find((span) => span.kind === 'server')!
    expect(request.resource['fw.name']).toBe('elysia')
    expect(request.native).toBe('HTTP request')
    expect(request.attributes).toMatchObject({
      'http.request.method': 'GET',
      'http.route': '/orders/:id',
      'http.response.status_code': '200',
      'url.path': '/orders/7',
    })
    expect(JSON.stringify(request.attributes)).not.toContain('secret')
  })

  test.concurrent('schema ไม่ผ่านชี้ที่ขั้นตอนตรวจข้อมูล และไม่นับเป็นข้อผิดพลาดของแอป', async () => {
    const { status, spans, outline } = await app.request('/orders/x')
    expect(status).toBe(422)
    expect(outline.at(-2)).toBe('  pipe validate params')
    const validation = spans.find((span) => span.layer === 'pipe')!
    expect(validation.attributes['error.type']).toBe('VALIDATION')
    expect(spans.some((span) => span.failed || span.exceptions.length)).toBe(false)
  })

  test.concurrent('guard ที่ปฏิเสธเป็นขั้นตอนสุดท้าย ไม่มี handler', async () => {
    const [resolved, hooked] = await Promise.all([
      app.request('/orders/7/pay', post({ amount: 1 })),
      app.request('/admin'),
    ])
    expect(resolved.status).toBe(401)
    expect(resolved.outline.at(-1)).toBe('  guard checkSession')
    expect(hooked.status).toBe(403)
    expect(hooked.outline.join()).toContain('guard onlyAdmin')
    expect(hooked.outline.join()).not.toContain('handler')
  })

  test.concurrent('handler ที่ผ่าน guard มาแล้วแสดงเสมอ แม้จบทันทีหรือ hook เปลี่ยน context', async () => {
    const { outline } = await app.request('/reports/daily')
    expect(outline).toContain('  guard loadUser')
    expect(outline).toContain('  handler GET /reports/daily')
  })

  test.concurrent('error ที่ไม่ได้ตั้งใจถูกบันทึกครั้งเดียวในชั้นที่เกิด พร้อม stack ของแอป', async () => {
    const { status, spans } = await app.request('/orders/500')
    expect(status).toBe(500)
    const recorded = spans.filter((span) => span.exceptions.length > 0)
    expect(recorded.map((span) => span.name)).toEqual(['OrderService.find'])
    expect(recorded[0]!.exceptions[0]).toMatchObject({
      'exception.type': 'Error',
      'exception.message': 'ฐานข้อมูลไม่ตอบ',
    })
    expect(recorded[0]!.exceptions[0]!['exception.stacktrace']).toContain('find')
    expect(spans.filter((span) => span.failed).map((span) => span.layer)).toContainValues([
      'provider',
      'handler',
      'request',
    ])
  })

  test.concurrent('error ที่มีสถานะ 4xx เป็นคำตอบปกติของแอป', async () => {
    const { status, spans } = await app.request('/orders/404')
    expect(status).toBe(404)
    expect(spans.some((span) => span.failed || span.exceptions.length)).toBe(false)
    expect(spans.find((span) => span.layer === 'handler')!.attributes['error.type']).toBe('OrderMissing')
  })

  test.concurrent('error ใน onRequest ถูกบันทึกแม้ Elysia ตอบ 200', async () => {
    const { spans } = await app.request('/broken-hook')
    expect(spans.flatMap((span) => span.exceptions).map((e) => e['exception.message'])).toEqual(['hook พัง'])
  })

  test.concurrent('route ที่ตอบค่าคงที่และที่ไม่มีอยู่ก็ถูกนับ', async () => {
    const [found, missing] = await Promise.all([app.request('/hello'), app.request('/nope')])
    expect(found.outline).toContain('  handler GET /hello')
    expect(missing.spans.find((span) => span.kind === 'server')!.attributes).toMatchObject({
      'http.response.status_code': '404',
      'url.path': '/nope',
    })
  })
})
