import { measureAlert, newErrorsSince, startOfMinute } from '@vitthas/alerts'
import type { AlertEvent, AlertIncident, AlertNotice } from '@vitthas/contracts'
import { type AlertPoint, incidentsOf, routeLabel } from '@vitthas/core'
import { type Database, listDeployments, schema } from '@vitthas/postgres'
import { eq } from 'drizzle-orm'
import type { Job, JobContext } from '../job'

const { alertIncident, alertRule, notificationDelivery } = schema

const MINUTE = 60_000
/** worker หยุดไปไม่เกินเท่านี้แล้วกลับมา ยังแจ้งเรื่องที่เกิดระหว่างนั้น */
const CATCH_UP_MS = 3 * 60 * MINUTE
const DEPLOYS_SHOWN = 3

type Stores = Pick<JobContext, 'postgres' | 'clickhouse'>
type Rule = Awaited<ReturnType<typeof enabledRules>>[number]

export const enabledRules = (postgres: Database) =>
  postgres.query.alertRule.findMany({
    where: { enabled: true },
    with: {
      project: { columns: { id: true, slug: true, name: true } },
      incidents: { orderBy: { startedAt: 'desc' }, limit: 1 },
    },
  })

type SavedIncident = Rule['incidents'][number]

const toIncident = ({ startedAt, endedAt, peakValue }: SavedIncident): AlertIncident => ({
  start: startedAt.getTime(),
  end: endedAt?.getTime() ?? null,
  peak: peakValue,
})

/** นาทีแรกที่ยังไม่ได้ตัดสิน ข้อมูลที่มาช้าจึงไม่ทำให้เรื่องที่แจ้งไปแล้วถูกแจ้งซ้ำ */
function undecidedFrom({ watchingSince, incidents: [last] }: Rule) {
  const watching = startOfMinute(watchingSince.getTime())
  const decided = last ? (last.endedAt ?? last.startedAt).getTime() + MINUTE : 0
  return Math.max(watching, decided)
}

async function labelOf({ clickhouse }: Stores, projectId: string, routeId: string) {
  const [route] = await clickhouse.query
    .table('request_stats_1m')
    .select(['method', 'route'])
    .where('project_id', 'eq', projectId)
    .where('route_id', 'eq', routeId)
    .limit(1)
    .execute()
  return route ? routeLabel({ method: route.method, path: route.route }) : routeId
}

async function noticeOf(
  stores: Stores,
  { name, metric, routeId, threshold, windowMinutes, project }: Rule,
  event: AlertEvent,
  incident: AlertIncident,
): Promise<AlertNotice> {
  const { postgres } = stores
  // ช่วงที่ทำให้ค่าเกินเกณฑ์เริ่มก่อนเวลาที่เกินเกณฑ์
  const from = incident.start + MINUTE - windowMinutes * MINUTE
  const to = (incident.end ?? Date.now()) + MINUTE
  const [route, deploys, errors] = await Promise.all([
    routeId && labelOf(stores, project.id, routeId),
    metric === 'newError'
      ? []
      : listDeployments(postgres, project.id, { from, to: incident.start + MINUTE, limit: DEPLOYS_SHOWN }),
    metric === 'newError' ? newErrorsSince(postgres, project.id, routeId, from) : [],
  ])
  return {
    event,
    test: false,
    project: { slug: project.slug, name: project.name },
    rule: { name, metric, routeId, route, threshold, windowMinutes },
    incident,
    deploys: deploys.map(({ service, version, ts }) => ({ service, version, ts })),
    errors: errors.flatMap(({ at, title, fingerprint }) => (at < to ? { title, fingerprint } : [])),
  }
}

/**
 * ข้อผิดพลาดใหม่ไม่มีคำว่ากลับมาปกติ ตอนจบจึงแจ้งเฉพาะตัวที่เพิ่มมาหลังข้อความแรก
 * ถ้าไม่มีเพิ่มก็ไม่ต้องส่ง
 */
async function recoveryOf(stores: Stores, rule: Rule, saved: SavedIncident, incident: AlertIncident) {
  const notice = await noticeOf(stores, rule, 'recovered', incident)
  if (rule.metric !== 'newError') return notice
  const first = await stores.postgres.query.notificationDelivery.findFirst({
    where: { incidentId: saved.id, event: 'firing' },
  })
  const told = new Set(first?.notice.errors.map((error) => error.fingerprint))
  const errors = notice.errors.filter((error) => !told.has(error.fingerprint))
  return errors.length > 0 ? { ...notice, errors } : null
}

type Change = {
  /** ไม่มีเมื่อเป็นเหตุการณ์ใหม่ */
  id?: string
  incident: AlertIncident
  notice: AlertNotice | null
}

async function changesOf(stores: Stores, rule: Rule, points: AlertPoint[]): Promise<Change[]> {
  const [last] = rule.incidents
  const open = last?.endedAt === null ? last : undefined
  const found = incidentsOf(points, rule, open && toIncident(open))
  const changes: Change[] = []
  if (open) {
    const incident = found.shift()!
    const unknown = points.length > CATCH_UP_MS / MINUTE && points.every(({ value }) => value === null)
    // ไม่มีคำขอพอให้ประเมินนานแล้ว บอกไม่ได้ว่าหายหรือไม่ จึงปิดโดยไม่ส่งข้อความว่าปกติ
    if (unknown)
      changes.push({ id: open.id, incident: { ...incident, end: points.at(-1)!.ts }, notice: null })
    else if (incident.end !== null)
      changes.push({ id: open.id, incident, notice: await recoveryOf(stores, rule, open, incident) })
    else if (incident.peak > open.peakValue) changes.push({ id: open.id, incident, notice: null })
  }
  for (const incident of found)
    changes.push({ incident, notice: await noticeOf(stores, rule, 'firing', incident) })
  return changes
}

/** เหตุการณ์กับรายการส่งบันทึกพร้อมกัน worker หยุดตรงไหนก็ไม่มีเหตุการณ์ที่ลืมแจ้ง */
const saveChanges = (postgres: Database, rule: Rule, changes: Change[]) =>
  postgres.transaction(async (tx) => {
    const [current] = await tx
      .select({ enabled: alertRule.enabled, watchingSince: alertRule.watchingSince })
      .from(alertRule)
      .where(eq(alertRule.id, rule.id))
      .for('update')
    // กฎถูกปิด ลบ หรือเปลี่ยนเงื่อนไขระหว่างที่คำนวณ ผลนี้จึงใช้ไม่ได้แล้ว
    if (!current?.enabled || current.watchingSince.getTime() !== rule.watchingSince.getTime()) return
    for (const { id, incident, notice } of changes) {
      const values = {
        startedAt: new Date(incident.start),
        endedAt: incident.end === null ? null : new Date(incident.end),
        peakValue: incident.peak,
      }
      const [saved] = id
        ? await tx.update(alertIncident).set(values).where(eq(alertIncident.id, id)).returning()
        : await tx
            .insert(alertIncident)
            .values({ ruleId: rule.id, ...values })
            .returning()
      if (notice)
        await tx.insert(notificationDelivery).values({
          incidentId: saved!.id,
          event: notice.event,
          notice,
          nextAttemptAt: new Date(),
        })
    }
  })

export async function evaluateRule(stores: Stores, rule: Rule, now: number) {
  const to = startOfMinute(now)
  const from = Math.max(to - CATCH_UP_MS, undecidedFrom(rule))
  if (from > to) return
  const points = await measureAlert(stores, rule.project.id, rule, { from, to, stepMinutes: 1 })
  const changes = await changesOf(stores, rule, points)
  if (changes.length > 0) await saveChanges(stores.postgres, rule, changes)
}

/** ประเมินกฎที่เปิดอยู่ทุกข้อ แล้วเปิดหรือปิดเหตุการณ์พร้อมสั่งส่งข้อความ */
export const evaluateAlerts: Job = {
  name: 'evaluate-alerts',
  everyMs: 30_000,
  async run({ postgres, clickhouse, log }) {
    const failures: unknown[] = []
    for (const rule of await enabledRules(postgres)) {
      try {
        await evaluateRule({ postgres, clickhouse }, rule, Date.now())
      } catch (error) {
        // กฎข้อหนึ่งมีปัญหา ไม่ควรทำให้กฎอื่นไม่ถูกประเมิน
        log.error('ประเมินกฎแจ้งเตือนไม่สำเร็จ', { ruleId: rule.id, error })
        failures.push(error)
      }
    }
    if (failures.length > 0) throw new AggregateError(failures, `ประเมินไม่สำเร็จ ${failures.length} กฎ`)
  },
}
