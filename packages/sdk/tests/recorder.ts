import { context, trace } from '@opentelemetry/api'
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks'
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace'
import { CleaningProcessor } from '../src/processor'
import { type RequestLayer, setRuntime } from '../src/runtime'

/** Sets up OpenTelemetry to keep spans in memory, for testing parts that need no server */
export function recordSpans(layers: Record<string, RequestLayer> = {}) {
  const exporter = new InMemorySpanExporter()
  const provider = new TracerProvider({
    spanProcessors: [new CleaningProcessor(new SimpleSpanProcessor({ exporter }))],
  })
  trace.setGlobalTracerProvider(provider)
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable())
  setRuntime({ framework: 'test', ownsProvider: true, layers, flush: () => provider.forceFlush() })

  return {
    /** Spans that ended during `run`, in the order they ended, without the request span around them */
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
