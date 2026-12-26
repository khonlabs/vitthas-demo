import { context, propagation, trace } from '@opentelemetry/api'
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks'
import { W3CTraceContextPropagator } from '@opentelemetry/core'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import { CompressionAlgorithm } from '@opentelemetry/otlp-exporter-base'
import {
  defaultResource,
  detectResources,
  envDetector,
  resourceFromAttributes,
} from '@opentelemetry/resources'
import { AlwaysOnSampler, BatchSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace'
import { API_KEY_HEADER, FW, type KnownFramework } from '@vitthas/semantics'
import { ReportingExporter } from './exporter'
import { instrumentLibraries } from './instrumentations'
import { warn } from './log'
import { hasApiKey, packageInfo, tracesUrl, type VitthasOptions } from './options'
import { CleaningProcessor } from './processor'
import { getRuntime, setRuntime } from './runtime'
import { deployedVersion } from './version'

const EXPORT = {
  /** The first trace should show up as soon as the user tries a request */
  scheduledDelayMillis: 1_000,
  /** Above this, new spans are dropped. Better than using memory without end while the receiver does not answer. */
  maxQueueSize: 8_192,
  maxExportBatchSize: 512,
}
const EXPORT_TIMEOUT_MS = 5_000
/** How much longer the app may take to exit in order to send the last traces */
const EXIT_TIMEOUT_MS = 2_000
/** Longer text is a payload that slipped in, not a description of the problem */
const MAX_VALUE_LENGTH = 16_384

const definedOnly = (attributes: Record<string, string | undefined>) =>
  Object.fromEntries(Object.entries(attributes).filter(([, value]) => value))

function describeApp(framework: KnownFramework, { service, version, environment }: VitthasOptions) {
  const app = packageInfo()
  const guessed = { 'service.name': app.name, 'deployment.environment.name': process.env.NODE_ENV }
  const declared = {
    'service.name': service,
    'service.version': version,
    'deployment.environment.name': environment,
    [FW.name]: framework,
  }
  const resource = defaultResource()
    .merge(resourceFromAttributes(definedOnly(guessed)))
    .merge(detectResources({ detectors: [envDetector] }))
    .merge(resourceFromAttributes(definedOnly(declared)))
  // Last, because finding the version can mean reading all code of the app. Only done when nobody says what it is.
  const known = resource.attributes['service.version'] || deployedVersion() || app.version
  return resource.merge(resourceFromAttributes({ 'service.version': known }))
}

/** Waiting spans have to arrive before the process ends, but the app still decides when it ends */
function flushOnExit(flush: () => Promise<void>) {
  process.once('beforeExit', flush)
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    // Runs before other handlers, so it can see whether the app handles the signal. If not, end the process in place of the default we replaced.
    process.prependOnceListener(signal, async () => {
      const handledByApp = process.listenerCount(signal) > 0
      await flush()
      if (!handledByApp) process.kill(process.pid, signal)
    })
  }
}

function startExporting(framework: KnownFramework, options: VitthasOptions) {
  const url = tracesUrl(options)
  const exporter = new ReportingExporter(
    new OTLPTraceExporter({
      url,
      headers: options.apiKey ? { [API_KEY_HEADER]: options.apiKey } : {},
      compression: CompressionAlgorithm.GZIP,
      timeoutMillis: EXPORT_TIMEOUT_MS,
    }),
    new URL(url).origin,
  )
  const processor = new CleaningProcessor(new BatchSpanProcessor({ exporter, ...EXPORT }))
  const provider = new TracerProvider({
    // The receiver decides which traces to keep, so the stats count every request
    sampler: new AlwaysOnSampler(),
    resource: describeApp(framework, options),
    spanLimits: { attributeValueLengthLimit: MAX_VALUE_LENGTH },
    spanProcessors: [processor],
  })
  const ownsProvider = trace.setGlobalTracerProvider(provider)
  if (ownsProvider) {
    context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable())
    propagation.setGlobalPropagator(new W3CTraceContextPropagator())
    instrumentLibraries()
  } else {
    warn(
      'This app already sets up OpenTelemetry, so only framework steps are added and sent the way you configured',
    )
  }
  const flush = async () => {
    // The receiver is not answering anyway, so do not make the app wait
    if (exporter.failing) return
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, EXIT_TIMEOUT_MS).unref())
    const sent = provider.forceFlush().then(() => exporter.forceFlush())
    await Promise.race([sent.catch(() => {}), timeout])
  }
  setRuntime({ framework, ownsProvider, layers: options.layers ?? {}, flush })
  flushOnExit(() => {
    exporter.close()
    return flush()
  })
}

/** Bun reads `.env` by itself, Node.js has to be told */
const NEEDS_ENV_FILE = process.versions.bun ? '' : ', then start your app with node --env-file=.env'

let warned = false

/**
 * Starts sending traces. Calling it again does nothing.
 * Measuring must never stop an app from starting, so wrong settings only cause a warning and the app runs unmeasured.
 */
export function start(framework: KnownFramework, options: VitthasOptions = {}) {
  if (getRuntime() || process.env.OTEL_SDK_DISABLED === 'true') return
  if (!hasApiKey(options)) {
    if (!warned && process.env.NODE_ENV !== 'test') {
      warn(
        `No API key is set, so no traces are sent. Copy the values from the Connect page into .env${NEEDS_ENV_FILE}`,
      )
    }
    warned = true
    return
  }
  try {
    startExporting(framework, options)
  } catch (error) {
    warn(
      `Could not start. Your app keeps running without sending traces: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
}

/** Sends waiting spans now. Call it before the app exits. */
export const flush = () => getRuntime()?.flush() ?? Promise.resolve()
