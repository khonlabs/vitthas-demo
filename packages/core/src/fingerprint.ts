import { createHash } from 'node:crypto'
import type { Grouping, StackFrame } from '@vitthas/contracts'
import { normalizeMessage } from './message'

export const shortHash = (parts: string[]) =>
  createHash('sha256').update(parts.join('\0')).digest('hex').slice(0, 16)

/** Longer messages usually have user data at the end */
const MAX_MESSAGE = 1_000

/** Code shared by many parts, such as an HTTP client. Failing here does not say who has the problem. */
const SHARED_CODE = /(?:^|\/)(?:libs?|utils?|common|shared|helpers?)(?:\/|$)/

/** Cannot connect. The message already names the dependency, so one outage is one issue however many places call it. */
const UNREACHABLE = /^(?:connect|getaddrinfo) E[A-Z_]+ \S/

/** The same file before and after a build, including files whose names end with a hash of each build */
const sourceName = (file: string) =>
  file
    .replace(/^(?:src|dist|build)\//, '')
    .replace(/\.[cm]?[jt]sx?$/, '')
    .replace(/-(?=[\w-]*[A-Z0-9])[\w-]{8}$/, '')

type Failure = {
  type: string
  message: string
  stack: StackFrame[]
  /** The route that was running. Null when it happened outside a request. */
  route: string | null
}

/**
 * It happened in the topmost app function. For shared code, follow the callers until one is found.
 * Line numbers and further callers are left out, so editing other code or calling from elsewhere is still the same issue.
 */
function placeOf(stack: StackFrame[]) {
  const place: string[] = []
  for (const frame of stack) {
    // Anonymous callbacks cannot be told apart, so use the function around them
    if (!frame.inApp || frame.fn === '<anonymous>') continue
    const file = sourceName(frame.file)
    const name = `${frame.fn} @ ${file}`
    if (!place.includes(name)) place.push(name)
    if (!SHARED_CODE.test(file)) return { place, found: true }
  }
  return { place, found: false }
}

/** What decides that it is the same issue. The UI shows it, so users can check the grouping themselves. */
export function groupingOf({ type, message, stack, route }: Failure): Grouping {
  const text = normalizeMessage(message.slice(0, MAX_MESSAGE))
  if (UNREACHABLE.test(message)) return { type, message: text, place: [], route: null }
  const { place, found } = placeOf(stack)
  const where = { place, route: found ? null : route }
  // The message of a SyntaxError depends on the data being read, so one place in the code gives endless messages
  const readsData = type === 'SyntaxError' && (found || route !== null)
  return { type, message: readsData ? null : text, ...where }
}

/** Includes the service name, because each service is deployed and fixed separately */
export const fingerprintOf = (service: string, { type, message, place, route }: Grouping) =>
  shortHash([service, type, message ?? '', ...place, route ?? ''])
