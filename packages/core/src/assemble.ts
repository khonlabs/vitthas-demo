import type { LayerTimes, StackFrame } from '@vitthas/contracts'
import type { Layer } from '@vitthas/semantics'
import { fingerprintOf, groupingOf } from './fingerprint'
import { type Route, routeLabel, routeOf } from './route'
import type { Span } from './span'
import { parseStack } from './stack'

export type AssembledSpan = Span & {
  /** เวลาที่ไม่ได้อยู่ใน span ลูก */
  selfMs: number
}

/** คำขอหรืองานหนึ่งครั้งที่บริการหนึ่งรับ */
export type RequestRecord = {
  entry: AssembledSpan
  route: Route
  /** เริ่ม trace นี้เอง ไม่ได้ถูกบริการอื่นในระบบเรียก */
  isRoot: boolean
  /** null เมื่อเป็นงานเบื้องหลัง */
  statusCode: number | null
  failed: boolean
  /** self time ของทุกอย่างใต้คำขอนี้ รวมบริการปลายทาง */
  layers: LayerTimes
  /** self time เฉพาะงานในบริการของตัวเอง */
  serviceLayers: LayerTimes
  /** ข้อผิดพลาดที่ทำให้คำขอนี้ล้มเหลว */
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
  /** ยังมีขั้นตอนที่แม่ในบริการเดียวกันไม่ถูกส่งมา คำขอจึงยังทำงานอยู่หรือแอปหยุดไปกลางคัน */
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

/** ความยาวรวมของช่วงเวลาโดยนับส่วนที่ซ้อนกันครั้งเดียว งานที่ทำพร้อมกันจึงไม่ถูกหักซ้ำ */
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
 * ช่วงเวลาของลูกที่อยู่ในช่วงของแม่ นาฬิกาคนละเครื่องไม่ตรงกัน
 * span ของบริการอื่นจึงใช้แค่ความยาวแล้ววางไว้กลางช่วงของแม่ โดยถือว่าเวลาเดินทางไปและกลับเท่ากัน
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
  // การลบทศนิยมอาจเหลือเศษติดลบเล็กน้อย
  return Math.max(0, time)
}

export function isEntrySpan(span: Span, parent: Span | null) {
  if (parent?.kind === span.kind && parent.service === span.service) return false
  if (span.kind === 'server' || span.kind === 'consumer' || span.layer === 'job') return true
  // span ขาออกที่ไม่มีแม่ เช่นการต่อฐานข้อมูลตอนเริ่มแอป ไม่ใช่งานที่ใครสั่งให้ทำ
  return span.parentSpanId === null && span.kind === 'internal'
}

function buildNodes(received: Span[]) {
  // SDK ส่งซ้ำได้เมื่อไม่แน่ใจว่าครั้งก่อนถึงหรือไม่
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

function sumLayers(root: Node, include: (node: Node) => boolean): LayerTimes {
  const times: Partial<Record<Layer, number>> = {}
  const visit = (node: Node) => {
    if (!include(node)) return
    times[node.span.layer] = (times[node.span.layer] ?? 0) + node.span.selfMs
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

type FoundException = ExceptionRecord & { node: Node }

/**
 * exception ตัวเดิมถูกบันทึกซ้ำทุกชั้นที่มันลอยผ่าน จุดเกิดเหตุคือชั้นในสุด
 * แต่ชั้นในสุดมักเป็น library ที่ไม่รู้ว่าแอปเรียกจากตรงไหน จึงใช้ stack จากชั้นนอกที่มีเฟรมของแอปแทน
 */
function collectExceptions(nodes: Node[]): FoundException[] {
  const found = nodes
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
  for (let current: Node | null = node; current; current = current.parent)
    if (current === ancestor) return true
  return false
}

/**
 * span ของคำขอ HTTP และฐานข้อมูลมาจาก instrumentation ที่ไม่รู้ว่าแอปใช้เฟรมเวิร์กอะไร
 * แต่บริการหนึ่งใช้เฟรมเวิร์กเดียว จึงใช้ค่าที่ span อื่นของบริการเดียวกันบอกไว้
 */
function withFramework(spans: Span[]) {
  const known = new Map(spans.filter((s) => s.framework).map((s) => [s.service, s.framework]))
  return spans.map((s) => (s.framework ? s : { ...s, framework: known.get(s.service) ?? '' }))
}

type AssembleOptions = {
  /** ส่วนก่อนหน้าของ trace นี้มีจุดเริ่มแล้ว คำขอที่ตามมาทีหลังจึงเป็นบริการที่ถูกเรียกต่อ */
  rootSeen?: boolean
}

/** ประกอบ span ของ trace เดียวกันเป็นคำขอและข้อผิดพลาด รองรับ trace ที่ span มาไม่ครบ */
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
        isRoot: node.span.parentSpanId === null || (node.parent === null && !rootSeen),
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
