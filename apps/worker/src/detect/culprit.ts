import {
  type ClickHouse,
  count,
  type DeployTarget,
  entriesThrough,
  instant,
  type RouteImpact,
  rawAs,
  type Side,
  sidesOf,
} from '@vitthas/clickhouse'
import { REPEATED_QUERY_MIN, type StackFrame } from '@vitthas/contracts'
import { framesInApp } from './finding'

/** พอให้เห็นขั้นตอนที่เปลี่ยนไปโดยไม่ต้องอ่านทุก span ของ route ที่มีคนเรียกมาก */
const TRACES = 100
const CAUSES = 3

/** query เดียวกันที่ค่าต่างกันนับเป็นขั้นตอนเดียว และค่าของผู้ใช้ไม่ถูกเก็บลงหลักฐาน */
export const STATEMENT = "normalizeQuery(attributes['db.query.text'])"

type Subject = { clickhouse: ClickHouse; projectId: string; deploy: DeployTarget; impact: RouteImpact }

/** ขั้นตอนเดียวกันใน trace หนึ่ง รวมทุกครั้งที่ถูกเรียก */
type Step = {
  trace_id: string
  service: string
  layer: string
  step: string
  is_query: number
  times: number
  self_ms: number
  span_id: string
  longest_ms: number
}

async function stepsOf({ clickhouse, projectId, deploy, impact }: Subject, side: Side) {
  const traces = await entriesThrough(clickhouse, projectId, deploy, side)
    .where('route_id', 'eq', impact.routeId)
    .where('sampled', 'eq', true)
    .where('failed', 'eq', false)
    .where('status_code', 'lt', 400)
    .select(['trace_id'])
    .orderBy('start_time', 'DESC')
    .limit(TRACES)
    .execute()
  const ids = traces.map((trace) => trace.trace_id)
  const steps: Step[] = await clickhouse.query
    .table('spans')
    .select([
      'trace_id',
      'service',
      'layer',
      rawAs<number, 'is_query'>("attributes['db.query.text'] != ''", 'is_query'),
      rawAs<string, 'step'>(`if(is_query, ${STATEMENT}, name)`, 'step'),
      count('times'),
      rawAs<number, 'self_ms'>('sum(spans.self_ms)', 'self_ms'),
      rawAs<string, 'span_id'>('argMax(spans.span_id, duration_ms)', 'span_id'),
      rawAs<number, 'longest_ms'>('max(duration_ms)', 'longest_ms'),
    ])
    .where('project_id', 'eq', projectId)
    .where('trace_id', 'in', ids)
    .groupBy(['trace_id', 'service', 'layer', 'is_query', 'step'])
    .execute()
  return { steps, traces: ids.length }
}

const keyOf = ({ service, layer, step }: Step) => [service, layer, step].join('\n')

/** ขั้นตอนที่กินเวลาเพิ่มขึ้นมากที่สุดหลัง deploy พร้อม trace ที่เห็นได้ชัด */
export async function slowerStep(subject: Subject) {
  const sides = sidesOf(subject.deploy, subject.impact.window)
  const [before, after] = await Promise.all([stepsOf(subject, sides.before), stepsOf(subject, sides.after)])
  // sampling อาจเก็บเฉพาะคำขอช้าหลัง deploy ขั้นตอนที่นานที่สุดในนั้นอาจนานเท่านี้มาตลอด
  if (before.traces === 0) return null
  const change = new Map<string, number>()
  for (const [{ steps, traces }, sign] of [
    [before, -1],
    [after, 1],
  ] as const)
    for (const step of steps)
      change.set(keyOf(step), (change.get(keyOf(step)) ?? 0) + (sign * step.self_ms) / traces)

  const [top] = [...change].reduce((most, next) => (next[1] > most[1] ? next : most), ['', 0])
  // trace ตัวแทนคือ trace กลาง ๆ ไม่ใช่ตัวที่ช้าที่สุดซึ่งมักมีเรื่องอื่นปนอยู่
  const same = after.steps.filter((step) => keyOf(step) === top).sort((a, b) => a.self_ms - b.self_ms)
  const typical = same[Math.floor(same.length / 2)]
  if (!typical) return null
  const { trace_id: traceId, step, times, self_ms, span_id: spanId, longest_ms } = typical
  return typical.is_query && times >= REPEATED_QUERY_MIN
    ? { type: 'repeated_query' as const, traceId, statement: step, count: times, totalMs: self_ms }
    : { type: 'span' as const, traceId, spanId, label: step, durationMs: longest_ms }
}

function failuresOf({ clickhouse, projectId, deploy, impact }: Subject, side: Side) {
  const failed = entriesThrough(clickhouse, projectId, deploy, side)
    .where('route_id', 'eq', impact.routeId)
    .where('failed', 'eq', true)
    .select(['trace_id', 'sampled'])
  return clickhouse.query
    .table('exceptions')
    .withCTE('failures', failed)
    .innerJoin('failures', 'trace_id', 'failures.trace_id')
    .where('project_id', 'eq', projectId)
    .where('time', 'gte', instant(side.from))
    .select([
      'fingerprint',
      'service',
      'type',
      count('total'),
      // trace ที่ sampling ไม่ได้เก็บเปิดดูไม่ได้ จึงเลือกตัวที่เก็บไว้ก่อน
      rawAs<[string, string, string, StackFrame[]], 'example'>(
        'argMax((exceptions.trace_id, message, span_name, stack), (sampled, time))',
        'example',
      ),
    ])
    .groupBy(['fingerprint', 'service', 'type'])
    .execute()
}

/** ข้อผิดพลาดที่ทำให้คำขอล้มเหลวบ่อยขึ้นหลัง deploy เรียงจากที่เกิดบ่อยที่สุด */
export async function newCauses(subject: Subject) {
  const { before, after } = subject.impact
  const sides = sidesOf(subject.deploy, subject.impact.window)
  const [earlier, later] = await Promise.all([
    failuresOf(subject, sides.before),
    failuresOf(subject, sides.after),
  ])
  const usual = new Map(earlier.map((cause) => [cause.fingerprint, cause.total / before.count]))
  return later
    .filter((cause) => cause.total / after.count > 2 * (usual.get(cause.fingerprint) ?? 0))
    .sort((a, b) => b.total - a.total)
    .slice(0, CAUSES)
    .map(({ fingerprint, service, type, total, example: [traceId, message, thrownIn, stack] }) => ({
      service,
      evidence: {
        type: 'exception' as const,
        traceId,
        fingerprint,
        exceptionType: type,
        message,
        thrownIn,
        count: total,
        stack: framesInApp(stack),
      },
    }))
}
