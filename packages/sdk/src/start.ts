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

const EXPORT = {
  /** trace แรกควรขึ้นหน้าจอทันทีที่ลองเรียก */
  scheduledDelayMillis: 1_000,
  /** เกินนี้ทิ้ง span ใหม่ ดีกว่าให้แอปกินหน่วยความจำไม่จบตอนที่ตัวรับไม่ตอบ */
  maxQueueSize: 8_192,
  maxExportBatchSize: 512,
}
const EXPORT_TIMEOUT_MS = 5_000
/** เวลาที่ยอมให้แอปปิดช้าลงเพื่อส่ง trace ชุดสุดท้าย */
const EXIT_TIMEOUT_MS = 2_000
/** ข้อความที่ยาวกว่านี้คือ payload ที่หลุดเข้ามา ไม่ใช่คำอธิบายของปัญหา */
const MAX_VALUE_LENGTH = 16_384

const definedOnly = (attributes: Record<string, string | undefined>) =>
  Object.fromEntries(Object.entries(attributes).filter(([, value]) => value))

function describeApp(framework: KnownFramework, { service, version, environment }: VitthasOptions) {
  const app = packageInfo()
  const guessed = {
    'service.name': app.name,
    'service.version': app.version,
    'deployment.environment.name': process.env.NODE_ENV,
  }
  const declared = {
    'service.name': service,
    'service.version': version,
    'deployment.environment.name': environment,
    [FW.name]: framework,
  }
  return defaultResource()
    .merge(resourceFromAttributes(definedOnly(guessed)))
    .merge(detectResources({ detectors: [envDetector] }))
    .merge(resourceFromAttributes(definedOnly(declared)))
}

/** span ที่ยังค้างอยู่ต้องไปถึงก่อนโปรเซสจบ แต่แอปยังเป็นคนกำหนดว่าจะจบเมื่อไร */
function flushOnExit(flush: () => Promise<void>) {
  process.once('beforeExit', flush)
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    // ทำงานก่อนตัวอื่น จึงเห็นว่าแอปจัดการสัญญาณนี้เองหรือไม่ ถ้าไม่ ต้องจบโปรเซสแทนค่าตั้งต้นที่เราไปแทนที่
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
    // ตัวรับเป็นผู้ตัดสินว่าจะเก็บ trace ไหน สถิติจึงนับจากทุกคำขอ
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
    warn('แอปตั้ง OpenTelemetry ไว้แล้ว จึงเพิ่มแค่ขั้นตอนของเฟรมเวิร์กและส่งไปตามที่ตั้งไว้เดิม')
  }
  const flush = async () => {
    // ตัวรับไม่ตอบอยู่แล้ว ไม่ต้องให้แอปรอปิด
    if (exporter.failing) return
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, EXIT_TIMEOUT_MS).unref())
    await Promise.race([provider.forceFlush().catch(() => {}), timeout])
  }
  setRuntime({ framework, ownsProvider, layers: options.layers ?? {}, flush })
  flushOnExit(flush)
}

/** Bun อ่าน `.env` เอง ส่วน Node.js ต้องบอก */
const NEEDS_ENV_FILE = process.versions.bun ? '' : ' แล้วเปิดแอปด้วย node --env-file=.env'

let warned = false

/**
 * เริ่มส่ง trace เรียกซ้ำไม่มีผล
 * การวัดผลต้องไม่ทำให้แอปเปิดไม่ได้ ตั้งค่าผิดจึงแค่เตือนแล้วปล่อยให้แอปทำงานโดยไม่วัด
 */
export function start(framework: KnownFramework, options: VitthasOptions = {}) {
  if (getRuntime() || process.env.OTEL_SDK_DISABLED === 'true') return
  if (!hasApiKey(options)) {
    if (!warned && process.env.NODE_ENV !== 'test') {
      warn(`ยังไม่ได้ตั้ง API key จึงไม่ส่ง trace คัดลอกค่าจากหน้าเชื่อมต่อไปวางใน .env${NEEDS_ENV_FILE}`)
    }
    warned = true
    return
  }
  try {
    startExporting(framework, options)
  } catch (error) {
    warn(`เริ่มไม่ได้ แอปทำงานต่อโดยไม่ส่ง trace: ${error instanceof Error ? error.message : error}`)
  }
}

/** ส่ง span ที่ค้างอยู่ทันที เรียกก่อนปิดแอป */
export const flush = () => getRuntime()?.flush() ?? Promise.resolve()
