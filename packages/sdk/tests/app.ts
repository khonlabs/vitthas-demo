import { createServer } from 'node:http'
import { context, trace } from '@opentelemetry/api'
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks'
import { ConsoleSpanExporter, SimpleSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace'
import { setRoute, start, startStep, traceCall } from '@vitthas/sdk'

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

if (process.env.OWN_PROVIDER) {
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable())
  trace.setGlobalTracerProvider(
    new TracerProvider({
      spanProcessors: [new SimpleSpanProcessor({ exporter: new ConsoleSpanExporter() })],
    }),
  )
}
start('nestjs')
if (process.env.OWN_SIGNAL_HANDLER) {
  process.on('SIGTERM', async () => {
    await wait(500)
    console.log('ปิดฐานข้อมูลแล้ว')
    process.exit(3)
  })
}

createServer((_, response) => {
  setRoute('/')
  const handle = () =>
    traceCall(startStep({ name: 'handler', layer: 'handler', native: 'test' }), () => response.end('ok'))
  if (!process.env.OWN_PROVIDER) return handle()
  trace.getTracer('app').startActiveSpan('request', (span) => {
    handle()
    span.end()
  })
}).listen(Number(process.env.PORT), () => console.log('listening'))
