/* โหลดก่อนแอปด้วย `node --import` หรือ `bun --preload` บันทึกข้อผิดพลาดด้วย SDK จริงของ OpenTelemetry จึงได้ attribute แบบเดียวกับที่ระบบรับ */
import { InMemorySpanExporter, NodeTracerProvider, SimpleSpanProcessor } from '@opentelemetry/sdk-trace-node'

const exporter = new InMemorySpanExporter()
const tracer = new NodeTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] }).getTracer(
  'corpus',
)

const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`)

globalThis.recordError = (error, request, route) => {
  const span = tracer.startSpan(route)
  span.recordException(error)
  span.end()
  const [{ events }] = exporter.getFinishedSpans()
  exporter.reset()
  send({ defect: request.headers['x-defect'], route, ...events[0].attributes })
}
globalThis.ready = (server) => send({ port: server.address().port })
