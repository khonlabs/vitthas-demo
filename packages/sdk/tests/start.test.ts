import { describe, expect, test } from 'bun:test'
import { launchTracedApp } from '@vitthas/testing/traced-app'

const APP = `${import.meta.dir}/app.ts`
const count = (text: string, part: string) => text.split(part).length - 1

describe.each(['bun', 'node'] as const)('แอปที่ใช้ SDK บน %s', (runtime) => {
  test.concurrent('trace ที่ยังค้างอยู่ถูกส่งก่อนปิด และโปรเซสจบด้วยสัญญาณเดิม', async () => {
    await using app = await launchTracedApp(APP, { runtime })
    await fetch(app.url)
    expect(await app.stop('SIGTERM')).toBe('SIGTERM')
    expect(app.collector.spans.map((span) => span.name).toSorted()).toEqual(['GET /', 'handler'])
  })

  test.concurrent('แอปที่จัดการสัญญาณเองยังเป็นคนกำหนดว่าจะจบอย่างไร', async () => {
    await using app = await launchTracedApp(APP, { runtime, env: { OWN_SIGNAL_HANDLER: '1' } })
    await fetch(app.url)
    expect(await app.stop('SIGTERM')).toBe(3)
    expect(app.logs).toContain('ปิดฐานข้อมูลแล้ว')
    expect(app.collector.spans).toHaveLength(2)
  })

  test.concurrent('ตัวรับที่ติดต่อไม่ได้ไม่ทำให้แอปช้าหรือปิดไม่ลง และเตือนครั้งเดียว', async () => {
    await using app = await launchTracedApp(APP, {
      runtime,
      env: { OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:1' },
    })
    const waitForWarning = async () => {
      while (!app.logs.includes('ส่ง trace ไปที่ http://127.0.0.1:1 ไม่ได้')) {
        const startedAt = performance.now()
        expect((await fetch(app.url)).status).toBe(200)
        expect(performance.now() - startedAt).toBeLessThan(500)
        await Bun.sleep(50)
      }
    }
    await waitForWarning()
    await fetch(app.url)
    await Bun.sleep(1_500)
    const stoppedAt = performance.now()
    await app.stop('SIGTERM')
    expect(performance.now() - stoppedAt).toBeLessThan(1_000)
    expect(count(app.logs, '[vitthas]')).toBe(1)
  }, 30_000)

  test.concurrent('key ผิดบอกให้ไปดู key ที่หน้าเชื่อมต่อ', async () => {
    await using app = await launchTracedApp(APP, {
      runtime,
      env: { OTEL_EXPORTER_OTLP_HEADERS: 'x-vitthas-key=wrong' },
    })
    expect((await fetch(app.url)).status).toBe(200)
    await app.stop('SIGTERM')
    expect(app.logs).toContain('API key ไม่ถูกต้อง')
  })

  test.concurrent('ไม่มี key แอปทำงานตามปกติและบอกวิธีตั้ง', async () => {
    await using app = await launchTracedApp(APP, { runtime, env: { OTEL_EXPORTER_OTLP_HEADERS: '' } })
    expect((await fetch(app.url)).status).toBe(200)
    expect(count(app.logs, 'ยังไม่ได้ตั้ง API key')).toBe(1)
  })
})

test('แอปที่ตั้ง OpenTelemetry ไว้แล้วได้ขั้นตอนของเฟรมเวิร์กเพิ่ม โดยส่งไปที่เดิม', async () => {
  await using app = await launchTracedApp(APP, { env: { OWN_PROVIDER: '1' } })
  await fetch(app.url)
  await app.stop('SIGTERM')
  expect(app.logs).toContain('แอปตั้ง OpenTelemetry ไว้แล้ว')
  expect(app.logs).toContain('handler')
  expect(app.collector.spans).toEqual([])
})
