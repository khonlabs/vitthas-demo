import { type Context, context, propagation, ROOT_CONTEXT } from '@opentelemetry/api'

/** Headers or metadata that travel with a message, such as `traceparent` */
export type Carrier = Record<string, unknown>

/** What a message has to carry so that whoever handles it continues the current trace. Empty outside a trace. */
export function sendContext(from: Context = context.active()): Record<string, string> {
  const carrier: Record<string, string> = {}
  propagation.inject(from, carrier)
  return carrier
}

/** The trace of the sender. Without one in the message, the work gets its own trace. */
export const receiveContext = (carrier: Carrier | undefined) =>
  propagation.extract(ROOT_CONTEXT, carrier ?? {})
