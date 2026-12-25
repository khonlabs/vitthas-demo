import { type Span, SpanStatusCode } from '@opentelemetry/api'

/** A `cause` that leads back to itself must not hang */
const MAX_CAUSES = 5

const FRAME = /^\s+at /

/** Any field of an error can be a getter that throws, or hold something else than its name says */
function readField(thrown: object, field: string): unknown {
  try {
    return (thrown as Record<string, unknown>)[field]
  } catch {
    return undefined
  }
}

/** Errors already recorded in each trace. The same one passes through several steps but is a single event. */
const recordedIn = new WeakMap<object, string>()

const asStatus = (value: unknown) =>
  typeof value === 'number' && value >= 100 && value < 600 ? value : undefined

/**
 * Errors made for telling the caller what is wrong, over protocols without a status:
 * `RpcException` and `WsException` in NestJS, and `GraphQLError` unless it wraps an error nobody expected.
 */
const isAnswer = (thrown: object) =>
  typeof readField(thrown, 'getError') === 'function' ||
  (thrown instanceof Error &&
    readField(thrown, 'name') === 'GraphQLError' &&
    !readField(thrown, 'originalError'))

/** A status sent to the caller on purpose, such as NotFoundException in NestJS or `throw status(404)` in Elysia */
function intendedStatus(thrown: unknown) {
  if (typeof thrown !== 'object' || thrown === null) return undefined
  // Errors of HTTP clients carry the status of the other service, not of this request
  if ('config' in thrown || 'request' in thrown) return undefined
  const getStatus = readField(thrown, 'getStatus')
  if (typeof getStatus === 'function') return asStatus(getStatus.call(thrown))
  if (isAnswer(thrown)) return 400
  const status = readField(thrown, 'statusCode') ?? readField(thrown, 'status')
  // `status(404)` in Elysia is not an Error, and `code` on an Error is a library code, such as 112 from MongoDB
  return asStatus(status ?? (thrown instanceof Error ? undefined : readField(thrown, 'code')))
}

/** `getStatus()` belongs to the app and may want arguments, and a Proxy can refuse every question */
function statusOf(thrown: unknown) {
  try {
    return intendedStatus(thrown)
  } catch {
    return undefined
  }
}

/** When several addresses cannot be reached, Node.js combines them in an AggregateError without a message */
const causeOf = (error: Error) =>
  error instanceof AggregateError && !error.message
    ? (readField(error, 'errors') as unknown[] | undefined)?.[0]
    : readField(error, 'cause')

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
  const code = readField(error, 'code')
  if (typeof code === 'string' && code) return code
  const name = readField(error, 'name')
  // A class that extends Error without setting `name` is still called Error
  const type = name === 'Error' ? (readField(error, 'constructor') as { name?: unknown })?.name : name
  return typeof type === 'string' && type ? type : 'Error'
}

const messageOf = (error: Error) => {
  const message = readField(error, 'message')
  return typeof message === 'string' ? message : ''
}

/** `Error.prepareStackTrace` lets a library turn the stack into anything */
function framesOf(error: Error) {
  const stack = readField(error, 'stack')
  return typeof stack === 'string' ? stack.split('\n').filter((line) => FRAME.test(line)) : []
}

/**
 * Records the root cause instead of the error wrapped around it. `fetch failed` says nothing, and some ORM wrappers print SQL values in the message.
 * The stack continues to the app's code, because the root cause is often in a library without any app frames.
 */
function recordException(span: Span, error: Error) {
  const chain = causeChain(error)
  const type = typeOf(chain[0])
  const message = messageOf(chain[0])
  span.addEvent('exception', {
    'exception.type': type,
    'exception.message': message,
    'exception.stacktrace': [`${type}: ${message}`, ...chain.flatMap(framesOf)].join('\n'),
  })
}

/** What is thrown does not have to be an Error. For an unknown object only the status is reported, because it may contain user data. */
function toError(thrown: unknown, status: number | undefined) {
  if (thrown instanceof Error) return thrown
  return new Error(typeof thrown === 'string' ? thrown : `HTTP ${status ?? 500}`)
}

/**
 * Rejecting a request with 4xx means the app works correctly, so it only says who rejected it and does not count as an error.
 * `answeredWith` is the status that the caller got, for frameworks that tell. It says more than the error does.
 */
export function recordFailure(span: Span, thrown: unknown, answeredWith?: number) {
  const status = answeredWith ?? statusOf(thrown)
  const error = toError(thrown, status)
  span.setAttribute('error.type', thrown instanceof Error ? typeOf(thrown) : (status?.toString() ?? 'Error'))
  if ((status ?? 500) < 500) return
  span.setStatus({ code: SpanStatusCode.ERROR, message: messageOf(causeChain(error)[0]) })
  const { traceId } = span.spanContext()
  // An object that is not an Error becomes a new one at every step, so remember what was thrown
  const event = typeof thrown === 'object' && thrown !== null ? thrown : error
  if (recordedIn.get(event) === traceId) return
  recordedIn.set(event, traceId)
  recordException(span, error)
}
