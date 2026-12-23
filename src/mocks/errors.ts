import type { z } from 'zod'
import { HOUR, MIN, NOW } from '~/lib/clock'
import type { ErrorDetailSchema, ErrorGroup, ErrorStatus, Scope } from '~/schemas'
import { slotsOf } from './aggregate'
import { fingerprintInput } from './fingerprint'
import type { ProjectDef } from './projects/types'
import { dataset, SPAN_MS } from './traces'

/** สถานะที่ผู้ใช้เปลี่ยนเอง แยกตามโปรเจกต์ */
const overrides = new Map<string, ErrorStatus>()
const overrideKey = (project: ProjectDef, fingerprint: string) => `${project.id} ${fingerprint}`

export function setErrorStatus(project: ProjectDef, fingerprint: string, status: ErrorStatus) {
  overrides.set(overrideKey(project, fingerprint), status)
}

export const firstSeen = (project: ProjectDef, fingerprint: string) =>
  dataset(project).traces.findLast((t) => t.fingerprint === fingerprint)!.ts

export function errorGroups(project: ProjectDef): ErrorGroup[] {
  const { traces, errors } = dataset(project)
  const byFingerprint = Map.groupBy(
    traces.filter((t) => t.fingerprint),
    (t) => t.fingerprint!,
  )
  return [...byFingerprint]
    .map(([fingerprint, own]): ErrorGroup => {
      const latest = own[0]
      const first = own[own.length - 1].ts
      const { error, span } = errors.get(latest.id)!
      return {
        fingerprint,
        type: error.type,
        message: error.message,
        service: span.service,
        layer: span.layer,
        native: span.native,
        thrownIn: span.name,
        routeId: latest.routeId,
        method: latest.method,
        path: latest.path,
        count: own.length,
        firstSeen: first,
        lastSeen: latest.ts,
        trend: slotsOf(own, SPAN_MS, HOUR).map((s) => s.items.length),
        // ไม่เกิดซ้ำเกิน 12 ชั่วโมงถือว่าแก้แล้ว จนกว่าผู้ใช้จะเปลี่ยนเอง
        status:
          overrides.get(overrideKey(project, fingerprint)) ??
          (NOW - latest.ts > 12 * HOUR ? 'resolved' : 'open'),
        // พบครั้งแรกภายใน 1 ชั่วโมงหลัง deploy ของบริการเดียวกัน
        suspectDeploy:
          project.deploys.find((d) => d.service === span.service && first >= d.ts && first - d.ts < HOUR) ??
          null,
      }
    })
    .sort((a, b) => b.lastSeen - a.lastSeen)
}

export const listErrors = (project: ProjectDef, service: Scope['service']) =>
  errorGroups(project).filter((g) => service === 'all' || g.service === service)

export function getError(project: ProjectDef, fingerprint: string): z.input<typeof ErrorDetailSchema> | null {
  const group = errorGroups(project).find((g) => g.fingerprint === fingerprint)
  if (!group) return null
  const { traces, errors } = dataset(project)
  const own = traces.filter((t) => t.fingerprint === fingerprint)
  const { error } = errors.get(own[0].id)!
  const bucketMs = 30 * MIN
  return {
    group,
    stack: error.stack,
    rawMessages: [...new Set(own.map((t) => errors.get(t.id)!.error.message))].slice(0, 4),
    fingerprintInput: fingerprintInput(error.type, error.message, error.stack),
    buckets: slotsOf(own, SPAN_MS, bucketMs).map(({ ts, items }) => ({ ts, count: items.length })),
    bucketMs,
    traces: own.slice(0, 8),
  }
}
