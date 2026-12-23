import type { z } from 'zod'
import { fingerprintInput } from '~/lib/fingerprint'
import type {
  AlertInput, AlertRule, Bucket, Deploy, DeployDetailSchema, ErrorDetailSchema, ErrorGroup, ErrorStatus, Insight,
  LayerTimes, OverviewSchema, Range, RequestsPageSchema, RequestsSearch, RouteCompare, RouteDetailSchema, RouteStats,
  SamplingPolicy, SamplingResultSchema, Scope, ServiceId, Stats, TraceDetailSchema, TraceSummary,
} from '~/schemas'
import { DEPLOYS, HOUR, MIN, NOW, ROUTES, SEED_ALERTS, SERVICES, SPAN_MS, type RouteDef } from './fixtures'
import { dataset, emptyLayers, spansOf, versionAt } from './traces'

/* คำนวณทุกตัวเลขจาก trace ชุดเดียวกัน เพื่อให้ทุกหน้าตรงกัน (ของจริงคือ query ใน ClickHouse) */

const RANGE: Record<Range, { ms: number; bucketMs: number }> = {
  '1h': { ms: HOUR, bucketMs: 3 * MIN },
  '6h': { ms: 6 * HOUR, bucketMs: 10 * MIN },
  '24h': { ms: 24 * HOUR, bucketMs: 30 * MIN },
}

function quantile(values: number[], q: number) {
  if (!values.length) return 0
  const s = [...values].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)]
}

const between = (from: number, to: number, service: Scope['service'] = 'all') =>
  dataset().traces.filter((t) => t.ts > from && t.ts <= to && (service === 'all' || t.service === service))

function statsOf(ts: TraceSummary[]): Stats {
  const d = ts.map((t) => t.duration)
  return {
    count: ts.length,
    p50: quantile(d, 0.5),
    p95: quantile(d, 0.95),
    errorRate: ts.length ? ts.filter((t) => t.failed).length / ts.length : 0,
  }
}

/** เวลาเฉลี่ยต่อคำขอที่ใช้ในแต่ละชั้น (self time) */
function meanLayers(ts: TraceSummary[]): LayerTimes {
  const out = emptyLayers()
  for (const t of ts) for (const k in out) out[k as keyof LayerTimes] += t.layers[k as keyof LayerTimes] / ts.length
  return out
}

function bucketsOf(ts: TraceSummary[], range: Range): Bucket[] {
  const { ms, bucketMs } = RANGE[range]
  const from = NOW - ms
  const groups: TraceSummary[][] = Array.from({ length: ms / bucketMs }, () => [])
  for (const t of ts) groups[Math.min(groups.length - 1, Math.floor((t.ts - from) / bucketMs))]?.push(t)
  return groups.map((g, i) => {
    const s = statsOf(g)
    return {
      ts: from + i * bucketMs, count: s.count, errors: g.filter((t) => t.failed).length,
      p50: s.count ? s.p50 : null, p95: s.count ? s.p95 : null,
    }
  })
}

function routeStats(def: RouteDef, ts: TraceSummary[], range: Range): RouteStats {
  const { ms } = RANGE[range]
  const step = ms / 12
  const from = NOW - ms
  const trend = Array.from({ length: 12 }, (_, i) => {
    const g = ts.filter((t) => t.ts > from + i * step && t.ts <= from + (i + 1) * step)
    return g.length ? quantile(g.map((t) => t.duration), 0.95) : null
  })
  return {
    ...statsOf(ts), id: def.id, method: def.method, path: def.path, service: def.service,
    framework: SERVICES[def.service].framework, layers: meanLayers(ts), trend,
  }
}

const deploysIn = (range: Range, service: Scope['service']) =>
  DEPLOYS.filter((d) => d.ts > NOW - RANGE[range].ms && (service === 'all' || d.service === service))

/* ---------- เทียบก่อน/หลัง deploy ---------- */

const COMPARE_MS = 2 * HOUR

function compareRoute(def: RouteDef, deploy: Deploy): RouteCompare {
  const all = between(deploy.ts - COMPARE_MS, deploy.ts + COMPARE_MS).filter((t) => t.routeId === def.id)
  const side = (ts: TraceSummary[]) => ({ ...statsOf(ts), layers: meanLayers(ts) })
  const before = side(all.filter((t) => t.ts < deploy.ts))
  const after = side(all.filter((t) => t.ts >= deploy.ts))
  const deltas = (Object.keys(before.layers) as (keyof LayerTimes)[]).map((l) => ({ l, d: after.layers[l] - before.layers[l] }))
  const top = deltas.reduce((a, b) => (Math.abs(b.d) > Math.abs(a.d) ? b : a))
  const enough = before.count >= 15 && after.count >= 15
  const ratio = after.p95 / (before.p95 || 1)
  const verdict = !enough ? 'same'
    : after.errorRate - before.errorRate > 0.04 ? 'errors'
    : ratio > 1.5 ? 'slower'
    : ratio < 0.67 ? 'faster'
    : 'same'
  return { routeId: def.id, method: def.method, path: def.path, before, after, verdict, topLayer: top.l, topLayerDelta: top.d }
}

function firstSeen(fingerprint: string) {
  return dataset().traces.findLast((t) => t.fingerprint === fingerprint)!.ts
}

export function listDeploys(service: Scope['service']): z.input<typeof DeployDetailSchema>[] {
  return DEPLOYS.filter((d) => service === 'all' || d.service === service).map((d) => getDeploy(d.id)!).reverse()
}

export function getDeploy(id: string): z.input<typeof DeployDetailSchema> | null {
  const deploy = DEPLOYS.find((d) => d.id === id)
  if (!deploy) return null
  return {
    deploy,
    windowMinutes: COMPARE_MS / MIN,
    routes: ROUTES.filter((r) => r.service === deploy.service).map((r) => compareRoute(r, deploy)),
    newErrors: groups()
      .filter((g) => g.suspectDeploy?.id === id)
      .map(({ fingerprint, type, message, count }) => ({ fingerprint, type, message, count })),
  }
}

/* ---------- ภาพรวมและ route ---------- */

export function getOverview({ range, service }: Scope): z.input<typeof OverviewSchema> {
  const { ms, bucketMs } = RANGE[range]
  const ts = between(NOW - ms, NOW, service)
  // งานเบื้องหลังใช้เวลานานตามปกติ ถ้ารวมด้วยจะบังอาการช้าของ HTTP จึงนับเมื่อเลือก worker เท่านั้น
  const http = (list: TraceSummary[]) => (service === 'worker' ? list : list.filter((t) => t.method !== 'JOB'))
  const deploys = deploysIn(range, service)
  const insights: Insight[] = deploys.flatMap((deploy) =>
    getDeploy(deploy.id)!.routes
      .filter((r) => r.verdict === 'slower' || r.verdict === 'errors')
      .map((route) => ({ deploy, route, sampleTraceId: sampleFor(route, deploy) })),
  )
  return {
    stats: statsOf(http(ts)),
    previous: 2 * ms <= SPAN_MS ? statsOf(http(between(NOW - 2 * ms, NOW - ms, service))) : null,
    buckets: bucketsOf(http(ts), range),
    bucketMs,
    deploys,
    insights,
    services: (Object.keys(SERVICES) as ServiceId[])
      .filter((s) => service === 'all' || s === service)
      .map((s) => {
        const own = ts.filter((t) => t.service === s)
        return { ...statsOf(own), service: s, framework: SERVICES[s].framework, version: versionAt(s, NOW), layers: meanLayers(own) }
      }),
  }
}

/** trace ตัวอย่างหลัง deploy: ถ้าปัญหาคือ error เอาอันที่พัง ถ้าช้าเอาอันที่ใกล้ p95 */
function sampleFor(route: RouteCompare, deploy: Deploy) {
  const after = between(deploy.ts, NOW).filter((t) => t.routeId === route.routeId)
  if (route.verdict === 'errors') {
    const failed = after.filter((t) => t.failed)
    const fresh = failed.find((t) => firstSeen(t.fingerprint!) >= deploy.ts)
    return (fresh ?? failed[0]).id
  }
  return after.reduce((a, b) => (Math.abs(b.duration - route.after.p95) < Math.abs(a.duration - route.after.p95) ? b : a)).id
}

export function listRoutes({ range, service }: Scope): RouteStats[] {
  const ts = between(NOW - RANGE[range].ms, NOW, service)
  return ROUTES.filter((r) => service === 'all' || r.service === service).map((r) =>
    routeStats(r, ts.filter((t) => t.routeId === r.id), range))
}

export function getRoute(id: string, range: Range): z.input<typeof RouteDetailSchema> | null {
  const def = ROUTES.find((r) => r.id === id)
  if (!def) return null
  const ts = between(NOW - RANGE[range].ms, NOW).filter((t) => t.routeId === id)
  return {
    route: routeStats(def, ts, range),
    buckets: bucketsOf(ts, range),
    bucketMs: RANGE[range].bucketMs,
    deploys: deploysIn(range, def.service),
    slowest: [...ts].sort((a, b) => b.duration - a.duration).slice(0, 6),
    failed: ts.filter((t) => t.failed).slice(0, 6),
  }
}

/* ---------- คำขอและ trace ---------- */

const PAGE_SIZE = 25

export function listRequests({ range, service }: Scope, s: RequestsSearch): z.input<typeof RequestsPageSchema> {
  const q = s.q?.trim().toLowerCase()
  const items = between(NOW - RANGE[range].ms, NOW, service).filter(
    (t) =>
      (!s.route || t.routeId === s.route) &&
      (!q || t.id.startsWith(q) || `${t.method} ${t.path}`.toLowerCase().includes(q)) &&
      (!s.status || (s.status === 'error' ? t.failed : s.status === '4xx' ? t.status >= 400 && t.status < 500 : t.status < 400)),
  )
  if (s.sort === 'slow') items.sort((a, b) => b.duration - a.duration)
  const page = Math.min(s.page ?? 1, Math.max(1, Math.ceil(items.length / PAGE_SIZE)))
  return { total: items.length, page, pageSize: PAGE_SIZE, items: items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) }
}

export function getTrace(id: string): z.input<typeof TraceDetailSchema> | null {
  const trace = dataset().traces.find((t) => t.id === id)
  const spans = spansOf(id)
  if (!trace || !spans) return null
  return {
    trace,
    spans,
    deploy: DEPLOYS.find((d) => d.service === trace.service && d.version === trace.version) ?? null,
    routeP50: quantile(dataset().traces.filter((t) => t.routeId === trace.routeId).map((t) => t.duration), 0.5),
  }
}

/* ---------- ข้อผิดพลาด ---------- */

const errorStatus = new Map<string, ErrorStatus>()

function groups(): ErrorGroup[] {
  const { traces, errors } = dataset()
  const byFp = Map.groupBy(traces.filter((t) => t.fingerprint), (t) => t.fingerprint!)
  return [...byFp].map(([fingerprint, ts]) => {
    const latest = ts[0]
    const { error, span } = errors.get(latest.id)!
    const first = ts.at(-1)!.ts
    const step = SPAN_MS / 24
    const trend = Array<number>(24).fill(0)
    for (const t of ts) trend[Math.min(23, Math.floor((t.ts - (NOW - SPAN_MS)) / step))]++
    return {
      fingerprint, type: error.type, message: error.message, service: span.service, layer: span.layer,
      native: span.native, thrownIn: span.name, routeId: latest.routeId, method: latest.method, path: latest.path,
      count: ts.length, firstSeen: first, lastSeen: latest.ts, trend,
      // ไม่เกิดซ้ำเกิน 12 ชั่วโมงถือว่าแก้แล้ว จนกว่าผู้ใช้จะเปลี่ยนเอง
      status: errorStatus.get(fingerprint) ?? (NOW - latest.ts > 12 * HOUR ? 'resolved' : 'open'),
      // ข้อผิดพลาดที่พบครั้งแรกภายใน 1 ชั่วโมงหลัง deploy ของบริการเดียวกัน
      suspectDeploy: DEPLOYS.find((d) => d.service === span.service && first >= d.ts && first - d.ts < HOUR) ?? null,
    } satisfies ErrorGroup
  }).sort((a, b) => b.lastSeen - a.lastSeen)
}

export const listErrors = (service: Scope['service']) => groups().filter((g) => service === 'all' || g.service === service)

export function getError(fingerprint: string): z.input<typeof ErrorDetailSchema> | null {
  const group = groups().find((g) => g.fingerprint === fingerprint)
  if (!group) return null
  const { traces, errors } = dataset()
  const own = traces.filter((t) => t.fingerprint === fingerprint)
  const { error } = errors.get(own[0].id)!
  const bucketMs = 30 * MIN
  const buckets = Array.from({ length: SPAN_MS / bucketMs }, (_, i) => ({ ts: NOW - SPAN_MS + i * bucketMs, count: 0 }))
  for (const t of own) buckets[Math.min(buckets.length - 1, Math.floor((t.ts - buckets[0].ts) / bucketMs))].count++
  return {
    group,
    stack: error.stack,
    rawMessages: [...new Set(own.map((t) => errors.get(t.id)!.error.message))].slice(0, 4),
    fingerprintInput: fingerprintInput(error.type, error.message, error.stack),
    buckets,
    bucketMs,
    traces: own.slice(0, 8),
  }
}

export function setErrorStatus(fingerprint: string, status: ErrorStatus) {
  errorStatus.set(fingerprint, status)
}

/* ---------- การแจ้งเตือน ---------- */

let rules = SEED_ALERTS.map((r) => ({ ...r }))

/** ไล่ประเมินกฎทีละช่วงเวลาตลอด 24 ชั่วโมงกับข้อมูลจำลอง */
export function evaluateRule(rule: Pick<AlertInput, 'metric' | 'routeId' | 'threshold' | 'windowMinutes'>) {
  const win = rule.windowMinutes * MIN
  const n = Math.floor(SPAN_MS / win)
  const start = NOW - n * win
  const slots: TraceSummary[][] = Array.from({ length: n }, () => [])
  for (const t of dataset().traces)
    if (t.ts > start && (rule.routeId === 'all' || t.routeId === rule.routeId))
      slots[Math.min(n - 1, Math.floor((t.ts - start) / win))].push(t)

  const values = slots.map((ts, i) => {
    if (rule.metric === 'newError') {
      const from = start + i * win
      const fps = new Set(ts.flatMap((t) => (t.fingerprint ? [t.fingerprint] : [])))
      return [...fps].filter((f) => firstSeen(f) >= from).length
    }
    if (ts.length < 5) return null
    const s = statsOf(ts)
    return rule.metric === 'p95' ? s.p95 : s.errorRate * 100
  })
  const over = (v: number | null) => v !== null && (rule.metric === 'newError' ? v >= rule.threshold : v > rule.threshold)

  const incidents: { start: number; end: number | null; peak: number }[] = []
  let open: (typeof incidents)[number] | null = null
  values.forEach((v, i) => {
    if (over(v)) {
      if (!open) incidents.push((open = { start: start + i * win, end: null, peak: v! }))
      open.peak = Math.max(open.peak, v!)
    } else if (open) {
      open.end = start + i * win
      open = null
    }
  })
  return { current: values.at(-1) ?? null, firing: over(values.at(-1) ?? null), incidents: incidents.reverse() }
}

export const listAlerts = (): AlertRule[] =>
  rules.map((r) => {
    const e = evaluateRule(r)
    return { ...r, ...e, firing: r.enabled && e.firing }
  })

export function createAlert(input: AlertInput) {
  rules = [{ ...input, id: `rule-${rules.length + 1}-${input.metric}-${input.routeId}`, enabled: true }, ...rules]
}
export function toggleAlert(id: string, enabled: boolean) {
  rules = rules.map((r) => (r.id === id ? { ...r, enabled } : r))
}
export function deleteAlert(id: string) {
  rules = rules.filter((r) => r.id !== id)
}

/* ---------- tail-based sampling ---------- */

export function simulateSampling(p: SamplingPolicy): z.input<typeof SamplingResultSchema> {
  const out = { total: 0, errors: 0, slow: 0, baseline: 0, dropped: 0, errorsTotal: 0, errorsLost: 0 }
  for (const t of dataset().traces) {
    out.total++
    if (t.failed) out.errorsTotal++
    // ใช้ trace id ตัดสิน ทุก span ของ trace เดียวกันจึงได้ผลเหมือนกัน
    const bucket = (parseInt(t.id.slice(0, 8), 16) / 0xffffffff) * 100
    if (p.keepErrors && t.failed) out.errors++
    else if (t.duration >= p.slowMs) out.slow++
    else if (bucket < p.baselinePercent) out.baseline++
    else {
      out.dropped++
      if (t.failed) out.errorsLost++
    }
  }
  return out
}
