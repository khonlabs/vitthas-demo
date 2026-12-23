import { MIN } from '~/lib/clock'
import type { AlertCondition, AlertInput, AlertPreview, AlertRule } from '~/schemas'
import { isJob, slotsOf, statsOf } from './aggregate'
import { firstSeen } from './errors'
import type { ProjectDef } from './projects/types'
import { dataset, SPAN_MS, type TraceRecord } from './traces'

type StoredRule = AlertInput & { id: string; enabled: boolean }

/** คำขอน้อยกว่านี้ p95 และอัตราล้มเหลวยังเชื่อไม่ได้ */
const MIN_SAMPLES = 5

const stored = new Map<string, StoredRule[]>()
const rulesOf = (project: ProjectDef) => stored.get(project.id) ?? project.alerts

type Slot = { ts: number; items: TraceRecord[] }

/** เวลาที่พบข้อผิดพลาดแต่ละชนิดครั้งแรกในช่วงนี้ เรียงจากก่อนไปหลัง */
const newErrorTimes = (project: ProjectDef, { ts, items }: Slot) =>
  [...new Set(items.flatMap((t) => t.fingerprint ?? []))]
    .map((f) => firstSeen(project, f))
    .filter((first) => first >= ts)
    .sort((a, b) => a - b)

/** ไล่ประเมินกฎทีละช่วงตลอด 24 ชั่วโมงกับข้อมูลจำลอง */
export function evaluateRule(project: ProjectDef, rule: AlertCondition): AlertPreview {
  const { metric, routeId, threshold, windowMinutes } = rule
  const windowMs = windowMinutes * MIN
  const traces = dataset(project).traces.filter((t) =>
    routeId === 'all' ? metric === 'newError' || !isJob(t) : t.routeId === routeId,
  )
  const slots = slotsOf(traces, SPAN_MS, windowMs)

  const measure = (slot: Slot, index: number) => {
    // ช่วงแรกสุดไม่มีอดีตให้เทียบ จึงบอกไม่ได้ว่าข้อผิดพลาดไหนใหม่
    if (metric === 'newError') return index === 0 ? null : newErrorTimes(project, slot).length
    if (slot.items.length < MIN_SAMPLES) return null
    const stats = statsOf(slot.items)
    return metric === 'p95' ? stats.p95 : stats.errorRate * 100
  }
  const breaches = (value: number | null): value is number =>
    value !== null && (metric === 'newError' ? value >= threshold : value > threshold)
  /** ค่าเฉลี่ยรู้ผลเมื่อจบช่วง ส่วนข้อผิดพลาดใหม่เตือนทันทีที่พบครบตามเกณฑ์ */
  const firedAt = (slot: Slot) =>
    metric === 'newError' ? newErrorTimes(project, slot)[Math.ceil(threshold) - 1] : slot.ts + windowMs

  const series = slots.map((slot, i) => ({ ts: slot.ts, value: measure(slot, i) }))
  const incidents: AlertPreview['incidents'] = []
  for (const [i, { ts, value }] of series.entries()) {
    const open = incidents[0]?.end === null ? incidents[0] : null
    if (breaches(value)) {
      if (open) open.peak = Math.max(open.peak, value)
      else incidents.unshift({ start: firedAt(slots[i]), end: null, peak: value })
    } else if (open) {
      open.end = ts + windowMs
    }
  }
  const current = series[series.length - 1].value
  return {
    condition: { metric, routeId, threshold, windowMinutes },
    current,
    firing: breaches(current),
    incidents,
    series,
  }
}

export const listAlerts = (project: ProjectDef): AlertRule[] =>
  rulesOf(project).map((rule) => {
    const { condition: _, ...result } = evaluateRule(project, rule)
    return { ...rule, ...result, firing: rule.enabled && result.firing }
  })

export function createAlert(project: ProjectDef, input: AlertInput) {
  stored.set(project.id, [{ ...input, id: crypto.randomUUID(), enabled: true }, ...rulesOf(project)])
}

export function toggleAlert(project: ProjectDef, id: string, enabled: boolean) {
  stored.set(
    project.id,
    rulesOf(project).map((r) => (r.id === id ? { ...r, enabled } : r)),
  )
}

export function deleteAlert(project: ProjectDef, id: string) {
  stored.set(
    project.id,
    rulesOf(project).filter((r) => r.id !== id),
  )
}
