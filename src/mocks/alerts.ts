import { MIN } from '~/lib/clock'
import type { AlertCondition, AlertInput, AlertPreview, AlertRule } from '~/schemas'
import { isJob, slotsOf, statsOf } from './aggregate'
import { firstSeen } from './errors'
import type { ProjectDef } from './projects/types'
import { dataset, SPAN_MS } from './traces'

type StoredRule = AlertInput & { id: string; enabled: boolean }

/** คำขอน้อยกว่านี้ p95 และอัตราล้มเหลวยังเชื่อไม่ได้ */
const MIN_SAMPLES = 5

const stored = new Map<string, StoredRule[]>()
const rulesOf = (project: ProjectDef) => stored.get(project.id) ?? project.alerts

/** ไล่ประเมินกฎทีละช่วงตลอด 24 ชั่วโมงกับข้อมูลจำลอง */
export function evaluateRule(project: ProjectDef, rule: AlertCondition): AlertPreview {
  const windowMs = rule.windowMinutes * MIN
  const traces = dataset(project).traces.filter((t) =>
    rule.routeId === 'all' ? rule.metric !== 'p95' || !isJob(t) : t.routeId === rule.routeId,
  )

  const series = slotsOf(traces, SPAN_MS, windowMs).map(({ ts, items }) => {
    if (rule.metric === 'newError') {
      const seen = new Set(items.flatMap((t) => t.fingerprint ?? []))
      return { ts, value: [...seen].filter((f) => firstSeen(project, f) >= ts).length }
    }
    if (items.length < MIN_SAMPLES) return { ts, value: null }
    const s = statsOf(items)
    return { ts, value: rule.metric === 'p95' ? s.p95 : s.errorRate * 100 }
  })

  const breaches = (value: number | null) =>
    value !== null && (rule.metric === 'newError' ? value >= rule.threshold : value > rule.threshold)

  const incidents: AlertPreview['incidents'] = []
  for (const { ts, value } of series) {
    const open = incidents[0]?.end === null ? incidents[0] : null
    if (value !== null && breaches(value)) {
      if (open) open.peak = Math.max(open.peak, value)
      else incidents.unshift({ start: ts, end: null, peak: value })
    } else if (open) {
      open.end = ts
    }
  }
  const current = series[series.length - 1].value
  return { current, firing: breaches(current), incidents, series }
}

export const listAlerts = (project: ProjectDef): AlertRule[] =>
  rulesOf(project).map((rule) => {
    const result = evaluateRule(project, rule)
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
