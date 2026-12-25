import { context, trace } from '@opentelemetry/api'
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks'
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace'
import { CleaningProcessor } from '../src/processor'
import { type RequestLayer, setRuntime } from '../src/runtime'

/** ตั้ง OpenTelemetry ให้เก็บ span ไว้ในหน่วยความจำ ใช้ทดสอบส่วนที่ไม่ต้องมีเซิร์ฟเวอร์ */
export function recordSpans(layers: Record<string, RequestLayer> = {}) {
  const exporter = new InMemorySpanExporter()
  const provider = new TracerProvider({
    spanProcessors: [new CleaningProcessor(new SimpleSpanProcessor({ exporter }))],
  })
  trace.setGlobalTracerProvider(provider)
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable())
  setRuntime({ framework: 'test', ownsProvider: true, layers, flush: () => provider.forceFlush() })

  return {
    /** span ที่จบระหว่าง `run` เรียงตามเวลาที่จบ ไม่รวม span ของคำขอที่ครอบไว้ */
    async inRequest(run: () => unknown) {
      exporter.reset()
      const request = trace.getTracer('test').startSpan('request')
      await context.with(trace.setSpan(context.active(), request), async () => run())
      request.end()
      return exporter.getFinishedSpans().filter((span) => span.name !== 'request')
    },
    spans: () => exporter.getFinishedSpans(),
    stop() {
      trace.disable()
      context.disable()
      setRuntime(undefined)
    },
  }
}
