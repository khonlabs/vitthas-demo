import { describe, expect, test } from 'bun:test'
import { launchTracedApp } from '@vitthas/testing/traced-app'

const APP = `${import.meta.dir}/app.ts`
const count = (text: string, part: string) => text.split(part).length - 1

describe.each(['bun', 'node'] as const)('app using the SDK on %s', (runtime) => {
  test.concurrent(
    'waiting traces are sent before exit, and the process ends with the same signal',
    async () => {
      await using app = await launchTracedApp(APP, { runtime })
      await fetch(app.url)
      expect(await app.stop('SIGTERM')).toBe('SIGTERM')
      expect(app.collector.spans.map((span) => span.name).toSorted()).toEqual(['GET /', 'handler'])
    },
  )

  test.concurrent('an app that handles signals itself still decides how it ends', async () => {
    await using app = await launchTracedApp(APP, { runtime, env: { OWN_SIGNAL_HANDLER: '1' } })
    await fetch(app.url)
    expect(await app.stop('SIGTERM')).toBe(3)
    expect(app.logs).toContain('database closed')
    expect(app.collector.spans).toHaveLength(2)
  })

  test.concurrent(
    'an unreachable receiver does not slow the app or block its exit, and warns once',
    async () => {
      await using app = await launchTracedApp(APP, {
        runtime,
        env: { OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:1' },
      })
      const waitForWarning = async () => {
        while (!app.logs.includes('Cannot send traces to http://127.0.0.1:1')) {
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
    },
    30_000,
  )

  test.concurrent('a wrong key says to look up the key on the Connect page', async () => {
    await using app = await launchTracedApp(APP, {
      runtime,
      env: { OTEL_EXPORTER_OTLP_HEADERS: 'x-vitthas-key=wrong' },
    })
    expect((await fetch(app.url)).status).toBe(200)
    await app.stop('SIGTERM')
    expect(app.logs).toContain('The API key is wrong')
  })

  test.concurrent('without a key the app works as usual and says how to set it', async () => {
    await using app = await launchTracedApp(APP, { runtime, env: { OTEL_EXPORTER_OTLP_HEADERS: '' } })
    expect((await fetch(app.url)).status).toBe(200)
    expect(count(app.logs, 'No API key is set')).toBe(1)
  })
})

test('an app that already sets up OpenTelemetry gets framework steps, sent to the same place as before', async () => {
  await using app = await launchTracedApp(APP, { env: { OWN_PROVIDER: '1' } })
  await fetch(app.url)
  await app.stop('SIGTERM')
  expect(app.logs).toContain('This app already sets up OpenTelemetry')
  expect(app.logs).toContain('handler')
  expect(app.collector.spans).toEqual([])
})
