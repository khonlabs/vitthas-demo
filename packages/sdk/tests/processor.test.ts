import { afterAll, expect, test } from 'bun:test'
import { trace } from '@opentelemetry/api'
import { recordSpans } from './recorder'

const recorder = recordSpans()
afterAll(recorder.stop)

/** The same span that OpenTelemetry instrumentation creates when the app calls another service */
async function callOut(url: string) {
  const [span] = await recorder.inRequest(() =>
    trace
      .getTracer('@opentelemetry/instrumentation-http')
      .startSpan('GET', { attributes: { 'http.request.method': 'GET', 'url.full': url } })
      .end(),
  )
  return { name: span!.name, url: span!.attributes['url.full'] }
}

test('URLs of external services keep only their shape, without ids, keys or the query string', async () => {
  const { name, url } = await callOut('https://user:pass@api.test/bot12345:secret/orders/42?key=secret')
  expect(name).toBe('GET api.test/:id/orders/:id')
  expect(url).toBe('https://api.test/:id/orders/:id')
})

test('a request through a proxy with two joined addresses neither breaks the app nor leaks', async () => {
  expect(await callOut('http://proxy:8080http://api.test/?key=secret')).toEqual({
    name: 'GET',
    url: undefined,
  })
})
