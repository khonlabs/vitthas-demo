import { afterAll, expect, test } from 'bun:test'
import { trace } from '@opentelemetry/api'
import { recordSpans } from './recorder'

const recorder = recordSpans()
afterAll(recorder.stop)

/** span แบบเดียวกับที่ instrumentation ของ OpenTelemetry สร้างเมื่อแอปเรียกบริการอื่น */
async function callOut(url: string) {
  const [span] = await recorder.inRequest(() =>
    trace
      .getTracer('@opentelemetry/instrumentation-http')
      .startSpan('GET', { attributes: { 'http.request.method': 'GET', 'url.full': url } })
      .end(),
  )
  return { name: span!.name, url: span!.attributes['url.full'] }
}

test('URL ของบริการภายนอกเหลือแค่โครง ไม่มีรหัส กุญแจ หรือ query string', async () => {
  const { name, url } = await callOut('https://user:pass@api.test/bot12345:secret/orders/42?key=secret')
  expect(name).toBe('GET api.test/:id/orders/:id')
  expect(url).toBe('https://api.test/:id/orders/:id')
})

test('คำขอผ่าน proxy ที่ได้ที่อยู่ต่อกันสองชั้นไม่ทำให้แอปพัง และไม่หลุดออกไป', async () => {
  expect(await callOut('http://proxy:8080http://api.test/?key=secret')).toEqual({
    name: 'GET',
    url: undefined,
  })
})
