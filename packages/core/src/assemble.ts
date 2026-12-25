import type { LayerTimes, StackFrame } from '@vitthas/contracts'
import type { Layer } from '@vitthas/semantics'
import { fingerprintOf, groupingOf } from './fingerprint'
import { type Route, routeLabel, routeOf } from './route'
import type { Span } from './span'
import { parseStack } from './stack'

export type AssembledSpan = Span & {
  /** Time not spent in child spans */
  selfMs: number
}

/** One request or job received by one service */
export type RequestRecord = {
  entry: AssembledSpan
  route: Route
  /** Nothing in the system was waiting for it: it started this trace itself, or came from a queue */
  isRoot: boolean
  /** Null for a background job */
  statusCode: number | null
  failed: boolean
  /** Self time of everything under this request, including downstream services */
  layers: LayerTimes
  /** Self time of work inside its own service only */
  serviceLayers: LayerTimes
  /** The error that made this request fail */
  fingerprint: string | null
}

export type ExceptionRecord = {
  span: AssembledSpan
  route: Route | null
  type: string
  message: string
  stack: StackFrame[]
  fingerprint: string
}

export type AssembledTrace = {
  traceId: string
  /** Some step's parent in the same service has not been sent, so the request is still running or the app stopped halfway */
  unfinished: boolean
  spans: AssembledSpan[]
  requests: RequestRecord[]
  exceptions: ExceptionRecord[]
}

type Node = {
  span: AssembledSpan
  parent: Node | null
  children: Node[]
  depth: number
  isEntry: boolean
}

type Interval = [start: number, end: number]

/** Total length of the periods, counting overlaps once, so work done at the same time is not subtracted twice */
function covered(intervals: Interval[]) {
  let total = 0
  let reached = Number.NEGATIVE_INFINITY
  for (const [start, end] of intervals.toSorted((a, b) => a[0] - b[0])) {
    if (end <= reached) continue
    total += end - Math.max(start, reached)
    reached = end
  }
  return total
}

/**
 * The part of the child's time inside the parent. Clocks on different machines differ,
 * so a span of another service keeps only its length and is centered in the parent, as if both network trips took equally long.
 */
function intervalWithin(parent: Span, child: Span): Interval {
  const start =
    child.service === parent.service
      ? child.startMs
      : parent.startMs + (parent.durationMs - child.durationMs) / 2
  const end = Math.min(start + child.durationMs, parent.startMs + parent.durationMs)
  const from = Math.max(start, parent.startMs)
  return [from, Math.max(from, end)]
}

function selfTime(span: Span, children: Span[]) {
  const time = span.durationMs - covered(children.map((child) => intervalWithin(span, child)))
  // Subtracting decimals can leave a tiny negative remainder
  return Math.max(0, time)
}

export function isEntrySpan(span: Span, parent: Span | null) {
  if (parent?.kind === span.kind && parent.service === span.service) return false
  if (span.kind === 'server' || span.kind === 'consumer' || span.layer === 'job') return true
  // An outgoing span without a parent, such as connecting to the database at startup, is not work anyone asked for
  return span.parentSpanId === null && span.kind === 'internal'
}

function buildNodes(received: Span[]) {
  // The SDK may send again when it is not sure the last attempt arrived
  const byId = new Map(received.map((span) => [span.spanId, span]))
  const spans = [...byId.values()]
  const parentOf = (span: Span) => (span.parentSpanId ? byId.get(span.parentSpanId) : undefined)
  const childrenOf = Map.groupBy(
    spans.filter((span) => parentOf(span)),
    (span) => span.parentSpanId,
  )
  const nodes: Node[] = []
  const visit = (span: Span, parent: Node | null): Node => {
    const children = childrenOf.get(span.spanId) ?? []
    const node: Node = {
      span: { ...span, selfMs: selfTime(span, children) },
      parent,
      children: [],
      depth: parent ? parent.depth + 1 : 0,
      isEntry: isEntrySpan(span, parent?.span ?? null),
    }
    nodes.push(node)
    node.children = children.map((child) => visit(child, node))
    return node
  }
  for (const span of spans) if (!parentOf(span)) visit(span, null)
  return nodes
}

function enclosingEntry(node: Node): Node | null {
  for (let current: Node | null = node; current; current = current.parent) if (current.isEntry) return current
  return null
}

const endOf = ({ startMs, durationMs }: Span) => startMs + durationMs

/** A stream or a hook after the answer goes on when the caller has its answer already, so only the time before that counts */
function selfTimeBefore(end: number, { span, children }: Node) {
  if (endOf(span) <= end) return span.selfMs
  const durationMs = Math.max(0, end - span.startMs)
  return selfTime(
    { ...span, durationMs },
    children.map((child) => child.span),
  )
}

/** Work from a queue. Whoever queued it had already moved on, so it is not part of their time or their failure. */
const isQueued = ({ span, isEntry }: Node) => isEntry && span.kind === 'consumer'

function sumLayers(root: Node, include: (node: Node) => boolean): LayerTimes {
  const times: Partial<Record<Layer, number>> = {}
  const end = endOf(root.span)
  const visit = (node: Node) => {
    if (node !== root && (isQueued(node) || !include(node))) return
    // The clock of another machine says nothing about when this request ended
    const time = node.span.service === root.span.service ? selfTimeBefore(end, node) : node.span.selfMs
    times[node.span.layer] = (times[node.span.layer] ?? 0) + time
    node.children.forEach(visit)
  }
  visit(root)
  return times
}

function statusCodeOf({ attributes: a, layer }: Span) {
  if (layer === 'job') return null
  const code = Number(a['http.response.status_code'])
  return Number.isInteger(code) && code > 0 ? code : null
}

/**
 * The app told the caller what is wrong with the request, such as a 404 for an order that does not exist, so it works as intended.
 * A 4xx that is a mistake of the app is marked as failed, such as an answer that breaks its own schema.
 */
function isRefused({ span }: Node) {
  const status = statusCodeOf(span) ?? 0
  return !span.failed && status >= 400 && status < 500
}

type FoundException = ExceptionRecord & { node: Node }

/**
 * The same exception is recorded at every layer it passes. It happened at the innermost one,
 * but that is often a library that does not know where the app called it, so use the stack of an outer layer that has app frames.
 */
function collectExceptions(nodes: Node[]): FoundException[] {
  const found = nodes
    .filter((node) => {
      const entry = enclosingEntry(node)
      return !entry || !isRefused(entry)
    })
    .toSorted((a, b) => b.depth - a.depth)
    .flatMap((node) =>
      node.span.exceptions.map(({ type, message, stacktrace }) => ({
        node,
        type,
        message,
        stack: parseStack(stacktrace),
      })),
    )
  const occurrences = Map.groupBy(found, ({ type, message }) => `${type}\0${message}`)
  return [...occurrences.values()].map((sameException) => {
    const innermost = sameException[0]!
    const { node, type, message } = innermost
    const { stack } = sameException.find(({ stack }) => stack.some((frame) => frame.inApp)) ?? innermost
    const entry = enclosingEntry(node)
    const route = entry && routeOf(entry.span)
    const grouping = groupingOf({ type, message, stack, route: route && routeLabel(route) })
    return {
      node,
      span: node.span,
      route,
      type,
      message,
      stack,
      fingerprint: fingerprintOf(node.span.service, grouping),
    }
  })
}

const isWithin = (node: Node, ancestor: Node) => {
  for (let current: Node | null = node; current; current = current.parent) {
    if (current === ancestor) return true
    if (isQueued(current)) return false
  }
  return false
}

/**
 * Spans of HTTP requests and databases come from instrumentation that does not know the app's framework.
 * A service uses only one framework, so take the value from other spans of the same service.
 */
function withFramework(spans: Span[]) {
  const known = new Map(spans.filter((s) => s.framework).map((s) => [s.service, s.framework]))
  return spans.map((s) => (s.framework ? s : { ...s, framework: known.get(s.service) ?? '' }))
}

type AssembleOptions = {
  /** An earlier part of this trace already has the start, so requests that arrive later are downstream services */
  rootSeen?: boolean
}

/** Assembles the spans of one trace into requests and errors. Works even when some spans are missing. */
export function assembleTrace(
  spans: [Span, ...Span[]],
  { rootSeen = false }: AssembleOptions = {},
): AssembledTrace {
  const nodes = buildNodes(withFramework(spans))
  const exceptions = collectExceptions(nodes)
  const requests = nodes
    .filter((node) => node.isEntry)
    .map((node): RequestRecord => {
      const statusCode = statusCodeOf(node.span)
      const failed = node.span.failed || (statusCode ?? 0) >= 500
      return {
        entry: node.span,
        route: routeOf(node.span),
        isRoot: node.span.parentSpanId === null || isQueued(node) || (node.parent === null && !rootSeen),
        statusCode,
        failed,
        layers: sumLayers(node, () => true),
        serviceLayers: sumLayers(node, (n) => n.span.service === node.span.service),
        fingerprint: failed ? (exceptions.find((e) => isWithin(e.node, node))?.fingerprint ?? null) : null,
      }
    })
  return {
    traceId: spans[0].traceId,
    unfinished: nodes.some((node) => !node.parent && node.span.parentSpanId !== null && !node.isEntry),
    spans: nodes.map((node) => node.span),
    requests,
    exceptions: exceptions.map(({ node: _node, ...record }) => record),
  }
}
