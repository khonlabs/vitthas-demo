import { type Attributes, type Context, context, SpanKind, trace } from '@opentelemetry/api'
import { receiveContext, sendContext, startStep } from '@vitthas/sdk'

/** The parts of a BullMQ job that say what it is, without its data */
type Job = {
  name?: string
  queueName?: string
  attemptsMade?: number
  timestamp?: number
  delay?: number
  repeatJobKey?: string
  opts?: { telemetry?: { metadata?: string } }
}

const SYSTEM = { 'messaging.system': 'bullmq' }

/** A trace with a longer gap in the middle says little about either end, so the job gets a trace of its own */
const MAX_WAIT_MS = 60_000

function senderOf({ opts, repeatJobKey }: Job, waitedMs: number) {
  const metadata = opts?.telemetry?.metadata
  // Every run of a repeated job would continue the request that set it up once
  if (!metadata || repeatJobKey || waitedMs > MAX_WAIT_MS) return undefined
  try {
    return receiveContext(JSON.parse(metadata))
  } catch {
    return undefined
  }
}

/** A queue is one route, and the job it carries continues the trace of the request that added it */
export function describeQueueJob(job: Job | undefined, attributes: Attributes) {
  const { name, queueName, attemptsMade = 0, timestamp = Date.now(), delay = 0 } = job ?? {}
  const waitedMs = Math.max(0, Date.now() - timestamp)
  return {
    parent: job && senderOf(job, waitedMs),
    attributes: {
      ...attributes,
      ...SYSTEM,
      'messaging.destination.name': queueName,
      'bullmq.job.name': name,
      'bullmq.job.attempt': attemptsMade + 1,
      'bullmq.job.waited_ms': Math.max(0, waitedMs - delay),
    },
  }
}

/** The span that BullMQ expects, for everything it does that is not adding a job */
const IGNORED = {
  setSpanOnContext: (active: Context) => active,
  setAttribute() {},
  setAttributes() {},
  addEvent() {},
  recordException() {},
  end() {},
}

/**
 * BullMQ calls this when it adds a job, and saves what `getMetadata` returns with the job, in the same format as `bullmq-otel`.
 * It asks around workers too, but those are traced where the app's own code runs.
 */
const telemetry = {
  tracer: {
    startSpan(name: string, { kind }: { kind: SpanKind }) {
      const step =
        kind === SpanKind.PRODUCER
          ? startStep({ name, layer: 'external', native: 'BullMQ queue', kind, attributes: SYSTEM })
          : undefined
      if (!step) return IGNORED
      let failure: unknown
      return {
        ...IGNORED,
        setSpanOnContext: () => step.context,
        recordException: (error: unknown) => {
          failure = error
        },
        end: () => step.end(failure),
      }
    },
  },
  contextManager: {
    with: <T>(active: Context, run: () => T) => context.with(active, run),
    active: () => context.active(),
    getMetadata: (active: Context) => (trace.getSpan(active) ? JSON.stringify(sendContext(active)) : ''),
    fromMetadata: (active: Context) => active,
  },
}

type Queue = { add: unknown; addBulk: unknown; opts?: { telemetry?: unknown }; telemetry?: unknown }

const isQueue = (value: unknown): value is Queue =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as Queue).add === 'function' &&
  typeof (value as Queue).addBulk === 'function'

/** Lets a queue or flow producer of BullMQ pass the current trace to the jobs it adds. An app that set this up itself keeps its own. */
export function linkQueue(value: unknown) {
  if (!isQueue(value)) return
  // A queue reads it from its options, and a flow producer from itself
  if (value.opts) value.opts.telemetry ??= telemetry
  value.telemetry ??= telemetry
}
