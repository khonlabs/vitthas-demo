import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { launchTracedApp, type TracedApp } from '@vitthas/testing/traced-app'

const CONSUMED = ['  middleware LocaleMiddleware', '  middleware requestId']
const member: RequestInit = {
  method: 'POST',
  body: '{"amount":1}',
  headers: { 'content-type': 'application/json', role: 'member' },
}
// อ่าน body เร็วกว่า 1 ms ไม่ถูกส่ง จึงมีบ้างไม่มีบ้างตามจังหวะของเครื่อง
const withoutParser = (outline: string[]) => outline.filter((line) => !/^ {2}pipe \w+Parser$/.test(line))

describe.each([
  ['bun', 'Express'],
  ['node', 'Express'],
  ['bun', 'Fastify'],
  ['node', 'Fastify'],
] as const)('แอป NestJS บน %s ที่ใช้ %s', (runtime, platform) => {
  let bank: Bun.Server<undefined>
  let app: TracedApp

  beforeAll(async () => {
    bank = Bun.serve({ port: 0, fetch: () => Response.json({ paid: true }) })
    app = await launchTracedApp(`${import.meta.dir}/app.ts`, {
      runtime,
      env: { BANK_URL: `http://127.0.0.1:${bank.port}`, FASTIFY: platform === 'Fastify' ? '1' : '' },
    })
  })
  afterAll(async () => {
    await app[Symbol.asyncDispose]()
    await bank.stop(true)
  })

  test.concurrent('คำขอหนึ่งครั้งเห็นทุกชั้นตามลำดับที่เดินผ่าน', async () => {
    const { body, outline, spans } = await app.request('/orders/7/pay', member)
    expect(JSON.parse(body)).toEqual({ data: { id: 7, paid: true } })
    expect(withoutParser(outline)).toEqual([
      'request POST /orders/:id/pay',
      '  guard verifySignature',
      ...CONSUMED,
      '  guard RolesGuard',
      '  middleware TimingInterceptor',
      '    middleware EnvelopeInterceptor',
      '      pipe ParseIntPipe param id',
      '      handler OrdersController.pay',
      '        provider OrdersService.pay',
      '          provider BankClient.charge',
      `            external GET 127.0.0.1:${bank.port}/charges/:id`,
    ])
    const natives = new Map(spans.map((span) => [span.name, span.native]))
    expect(natives.get('RolesGuard')).toBe('guard')
    expect(natives.get('EnvelopeInterceptor')).toBe('interceptor')
    expect(natives.get('OrdersController.pay')).toBe('controller method')
    expect(natives.get('BankClient.charge')).toBe('@Injectable provider')
    expect(spans.find((span) => span.kind === 'server')!.resource['fw.name']).toBe('nestjs')
  })

  test.concurrent('guard ที่ปฏิเสธเป็นขั้นตอนสุดท้าย และไม่นับเป็นข้อผิดพลาดของแอป', async () => {
    const { status, outline, spans } = await app.request('/orders/7/pay', { method: 'POST' })
    expect(status).toBe(403)
    expect(outline.at(-1)).toBe('  guard RolesGuard')
    expect(spans.some((span) => span.failed || span.exceptions.length)).toBe(false)
  })

  test.concurrent('ข้อมูลไม่ผ่านชี้ที่ pipe และบอกว่าเป็นข้อมูลส่วนไหน', async () => {
    const { status, outline, spans } = await app.request('/orders/x')
    expect(status).toBe(400)
    expect(outline.at(-1)).toBe('    pipe ParseIntPipe param id')
    expect(spans.find((span) => span.layer === 'pipe')!.attributes['error.type']).toBe('BadRequestException')
    expect(spans.some((span) => span.failed)).toBe(false)
  })

  test.concurrent('error ถูกบันทึกครั้งเดียวในชั้นที่เกิด พร้อม stack ของแอป', async () => {
    const [missing, broken] = await Promise.all([app.request('/orders/404'), app.request('/orders/500')])
    expect(missing.status).toBe(404)
    expect(missing.spans.some((span) => span.failed)).toBe(false)
    expect(broken.status).toBe(500)
    const recorded = broken.spans.filter((span) => span.exceptions.length > 0)
    expect(recorded.map((span) => span.name)).toEqual(['OrdersService.find'])
    expect(recorded[0]!.exceptions[0]!['exception.message']).toBe('ฐานข้อมูลไม่ตอบ')
    expect(recorded[0]!.exceptions[0]!['exception.stacktrace']).toMatch(/at (OrdersService\.)?find .*tests/)
  })

  test.concurrent('Observable นับเวลาจนส่งค่าครบ และ Subject ยังเป็นตัวเดิม', async () => {
    const [watched, same] = await Promise.all([
      app.request('/orders/7/watch'),
      app.request('/orders/changes/same'),
    ])
    expect(JSON.parse(watched.body)).toEqual({ id: 7 })
    for (const name of ['OrdersController.watch', 'OrdersService.watch']) {
      expect(watched.spans.find((span) => span.name === name)!.durationMs).toBeGreaterThan(4)
    }
    expect(JSON.parse(same.body)).toEqual({ same: true })
  })

  test.concurrent('provider ที่สร้างใหม่ทุกคำขอถูกวัด และ route ที่ยกเว้นไม่มี middleware', async () => {
    const { outline } = await app.request('/cart')
    expect(outline).toContain('      provider CartService.load')
    expect(outline.join()).not.toContain('LocaleMiddleware')
  })

  test.concurrent('งานตามเวลาแต่ละรอบเป็น trace ของตัวเอง', async () => {
    const [job] = await app.collector.waitFor((spans) => spans.filter((span) => span.layer === 'job'))
    expect(job).toMatchObject({
      name: 'CleanupService.removeExpired',
      native: '@Interval',
      parentId: undefined,
    })
  })
})
