import { type Span, SpanStatusCode } from '@opentelemetry/api'

/** A `cause` that leads back to itself must not hang */
const MAX_CAUSES = 5

const FRAME = /^\s+at /

/** Errors already recorded in each trace. The same one passes through several steps but is a single event. */
const recordedIn = new WeakMap<Error, string>()

const asStatus = (value: unknown) =>
  typeof value === 'number' && value >= 100 && value < 600 ? value : undefined

/** A status sent to the caller on purpose, such as NotFoundException in NestJS or `throw status(404)` in Elysia */
function intendedStatus(thrown: unknown) {
  if (typeof thrown !== 'object' || thrown === null) return undefined
  // Errors of HTTP clients carry the status of the other service, not of this request
  if ('config' in thrown || 'request' in thrown) return undefined
  const { getStatus, statusCode, status, code } = thrown as Record<string, unknown>
  if (typeof getStatus === 'function') return asStatus(getStatus.call(thrown))
  // `status(404)` in Elysia is not an Error, and `code` on an Error is a library code, such as 112 from MongoDB
  return asStatus(statusCode ?? status ?? (thrown instanceof Error ? undefined : code))
}

/** When several addresses cannot be reached, Node.js combines them in an AggregateError without a message */
const causeOf = (error: Error) =>
  error instanceof AggregateError && !error.message ? error.errors[0] : error.cause

/** From the root cause out to the error that the app sees */
function causeChain(error: Error) {
  const chain = [error]
  for (
    let cause = causeOf(error);
    cause instanceof Error && chain.length < MAX_CAUSES;
    cause = causeOf(cause)
  ) {
    chain.unshift(cause)
  }
  return chain as [Error, ...Error[]]
}

const typeOf = (error: Error) => {
  const { code } = error as { code?: unknown }
  if (typeof code === 'string' && code) return code
  // A class that extends Error without setting `name` is still called Error
  return error.name === 'Error' ? error.constructor.name : error.name
}

/**
 * Records the root cause instead of the error wrapped around it. `fetch failed` says nothing, and some ORM wrappers print SQL values in the message.
 * The stack continues to the app's code, because the root cause is often in a library without any app frames.
 */
function recordException(span: Span, error: Error) {
  const chain = causeChain(error)
  const type = typeOf(chain[0])
  const frames = chain.flatMap(({ stack }) => stack?.split('\n').filter((line) => FRAME.test(line)) ?? [])
  span.addEvent('exception', {
    'exception.type': type,
    'exception.message': chain[0].message,
    'exception.stacktrace': [`${type}: ${chain[0].message}`, ...frames].join('\n'),
  })
}

/** What is thrown does not have to be an Error. For an unknown object only the status is reported, because it may contain user data. */
function toError(thrown: unknown, status: number | undefined) {
  if (thrown instanceof Error) return thrown
  return new Error(typeof thrown === 'string' ? thrown : `HTTP ${status ?? 500}`)
}

/** Rejecting a request with 4xx means the app works correctly, so it only says who rejected it and does not count as an error */
export function recordFailure(span: Span, thrown: unknown) {
  const status = intendedStatus(thrown)
  const error = toError(thrown, status)
  span.setAttribute('error.type', thrown instanceof Error ? typeOf(thrown) : (status?.toString() ?? 'Error'))
  if ((status ?? 500) < 500) return
  const [{ message }] = causeChain(error)
  span.setStatus({ code: SpanStatusCode.ERROR, message })
  const { traceId } = span.spanContext()
  if (recordedIn.get(error) === traceId) return
  recordedIn.set(error, traceId)
  recordException(span, error)
}
