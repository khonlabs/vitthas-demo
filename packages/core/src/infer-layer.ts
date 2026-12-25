import { FW, isLayer, type Layer } from '@vitthas/semantics'
import type { SpanKind } from './span'

type Attributes = Record<string, string>
type Instrumentation = { attribute: string; framework: string; layers: Record<string, Layer> }

/**
 * Standard OpenTelemetry instrumentation names the kind of step with its own attributes.
 * This is coarser than an adapter, but newly connected apps see middleware and handlers right away.
 */
const INSTRUMENTATIONS: Instrumentation[] = [
  {
    attribute: 'express.type',
    framework: 'express',
    layers: { middleware: 'middleware', router: 'middleware', request_handler: 'handler' },
  },
  // Express 5 uses the separate `router` package
  {
    attribute: 'router.type',
    framework: 'express',
    layers: { middleware: 'middleware', request_handler: 'handler' },
  },
  {
    attribute: 'fastify.type',
    framework: 'fastify',
    layers: { hook: 'middleware', 'request-handler': 'handler' },
  },
  {
    attribute: 'nestjs.type',
    framework: 'nestjs',
    layers: { request_context: 'handler', handler: 'handler' },
  },
  { attribute: 'koa.type', framework: 'koa', layers: { middleware: 'middleware', router: 'handler' } },
]

const instrumentationOf = (attributes: Attributes) =>
  INSTRUMENTATIONS.find(({ attribute }) => attributes[attribute] !== undefined)

/**
 * The layer of a span is `fw.layer` from the adapter, or else a guess from the OpenTelemetry semantic conventions.
 * So an app with plain OpenTelemetry still sees database and external service time separately.
 */
export function inferLayer(kind: SpanKind, attributes: Attributes): Layer {
  const declared = attributes[FW.layer]
  if (isLayer(declared)) return declared
  if (kind === 'server') return 'request'
  if (kind === 'consumer') return 'job'
  if (attributes['db.system.name']) return 'db'
  if (kind === 'client' || kind === 'producer') return 'external'
  const step = instrumentationOf(attributes)
  return step?.layers[attributes[step.attribute]!] ?? 'provider'
}

/** The framework named by the adapter or instrumentation in the span. Empty means unknown. */
export const inferFramework = (attributes: Attributes) =>
  attributes[FW.name] || instrumentationOf(attributes)?.framework || ''
