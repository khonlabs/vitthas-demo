import { HOUR, NOW } from '~/lib/clock'
import {
  LayerSchema,
  type LayerTimes,
  type ServiceId,
  type Span,
  type SpanError,
  type TraceSummary,
} from '~/schemas'
import type { Node, ProjectDef, RouteDef } from './projects/types'
import { hex, type Rng, rngFrom } from './random'

export const SPAN_MS = 24 * HOUR

/** ส่วนของคำขอที่บริการหนึ่งรับผิดชอบ */
type ServicePart = { duration: number; failed: boolean; layers: LayerTimes }
export type TraceRecord = TraceSummary & { parts: Map<ServiceId, ServicePart> }

type Seed = { seed: number; route: RouteDef; ts: number }
export type Dataset = {
  traces: TraceRecord[]
  seeds: Map<string, Seed>
  errors: Map<string, { error: SpanError; span: Span }>
}

export const emptyLayers = () => Object.fromEntries(LayerSchema.options.map((l) => [l, 0])) as LayerTimes

export function versionAt(project: ProjectDef, service: ServiceId, ts: number) {
  const last = project.deploys.findLast((d) => d.service === service && d.ts <= ts)
  return last?.version ?? project.services[service].version
}

/* ---------- แปลงต้นไม้ของขั้นตอนเป็น span ---------- */

const hasError = (n: Node): boolean => !!n.error || n.children.some(hasError)
const durationOf = (n: Node): number => n.self + n.children.reduce((sum, c) => sum + durationOf(c), 0)

function flatten(project: ProjectDef, root: Node, r: Rng, ts: number): Span[] {
  const spans: Span[] = []
  const walk = (n: Node, parentId: string | null, start: number) => {
    const id = hex(r, 16)
    const fromFramework = n.layer !== 'db' && n.layer !== 'external'
    spans.push({
      id,
      parentId,
      service: n.service,
      framework: n.framework,
      name: n.name,
      layer: n.layer,
      native: n.native,
      start,
      duration: durationOf(n),
      self: n.self,
      failed: hasError(n),
      error: n.error ?? null,
      attributes: {
        'service.name': n.service,
        'service.version': versionAt(project, n.service, ts),
        ...(fromFramework && { 'fw.name': n.framework, 'fw.layer': n.layer, 'fw.native': n.native }),
        ...n.attributes,
      },
    })
    let cursor = start + n.self * (n.children.length ? 0.6 : 1)
    for (const c of n.children) {
      walk(c, id, cursor)
      cursor += durationOf(c)
    }
  }
  walk(root, null, 0)
  return spans
}

function expand(project: ProjectDef, { seed, route, ts }: Seed) {
  const r = rngFrom(seed)
  const id = hex(r, 32)
  const { root, status } = route.build({
    r,
    ts,
    label: route.method === 'JOB' ? route.path : `${route.method} ${route.path}`,
    after: (deployId) => ts >= project.deploys.find((d) => d.id === deployId)!.ts,
  })
  return { id, status, spans: flatten(project, root, r, ts) }
}

/* ---------- สร้าง trace ทั้ง 24 ชั่วโมง ---------- */

/** คนใช้มากช่วงกลางวัน น้อยช่วงตีสาม */
const load = (ts: number) => {
  const hour = ((ts + 7 * HOUR) % (24 * HOUR)) / HOUR
  return 0.62 - 0.38 * Math.cos(((hour - 3) / 24) * 2 * Math.PI)
}

function summarize(project: ProjectDef, seed: Seed): { record: TraceRecord; culprit?: Span } {
  const { id, status, spans } = expand(project, seed)
  const { route, ts } = seed
  const layers = emptyLayers()
  const parts: TraceRecord['parts'] = new Map()
  for (const span of spans) {
    layers[span.layer] += span.self
    // span แรกของบริการคือจุดที่คำขอเข้ามา
    let part = parts.get(span.service)
    if (!part) {
      part = { duration: span.duration, failed: span.failed, layers: emptyLayers() }
      parts.set(span.service, part)
    }
    part.layers[span.layer] += span.self
  }
  const culprit = spans.find((s) => s.error)
  return {
    culprit,
    record: {
      id,
      routeId: route.id,
      method: route.method,
      path: route.path,
      service: route.service,
      version: versionAt(project, route.service, ts),
      ts,
      duration: spans[0].duration,
      status,
      failed: status >= 500,
      layers,
      fingerprint: culprit?.error?.fingerprint ?? null,
      parts,
    },
  }
}

function generate(project: ProjectDef): Dataset {
  const r = rngFrom(project.seed)
  const weights = project.routes.reduce((sum, x) => sum + x.weight, 0)
  const pickRoute = () => {
    let x = r() * weights
    for (const route of project.routes) {
      x -= route.weight
      if (x < 0) return route
    }
    return project.routes[0]
  }
  const times: number[] = []
  while (times.length < project.requests) {
    const ts = NOW - r() * SPAN_MS
    if (r() < load(ts)) times.push(Math.floor(ts))
  }
  times.sort((a, b) => b - a)

  const data: Dataset = { traces: [], seeds: new Map(), errors: new Map() }
  times.forEach((ts, i) => {
    const seed: Seed = { seed: Math.imul(i + 1, 2654435761) ^ project.seed, route: pickRoute(), ts }
    const { record, culprit } = summarize(project, seed)
    data.traces.push(record)
    data.seeds.set(record.id, seed)
    if (culprit?.error) data.errors.set(record.id, { error: culprit.error, span: culprit })
  })
  return data
}

const cache = new Map<string, Dataset>()

/** สร้างครั้งเดียวต่อโปรเจกต์เมื่อถูกเรียกใช้ เรียงจากใหม่ไปเก่า */
export function dataset(project: ProjectDef): Dataset {
  const cached = cache.get(project.id)
  if (cached) return cached
  const data = generate(project)
  cache.set(project.id, data)
  return data
}

/** span เก็บเป็น seed แล้วสร้างใหม่เมื่อเปิดดู จึงไม่ต้องถือไว้ในหน่วยความจำทั้งหมด */
export function spansOf(project: ProjectDef, traceId: string) {
  const seed = dataset(project).seeds.get(traceId)
  return seed ? expand(project, seed).spans : null
}
