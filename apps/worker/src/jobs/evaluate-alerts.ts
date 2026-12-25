import { measureAlert, newErrorsSince, startOfMinute } from '@vitthas/alerts'
import type { AlertEvent, AlertIncident, AlertNotice } from '@vitthas/contracts'
import { type AlertPoint, incidentsOf, routeLabel } from '@vitthas/core'
import { type Database, listDeployments, schema } from '@vitthas/postgres'
import { eq } from 'drizzle-orm'
import type { Job, JobContext } from '../job'

const { alertIncident, alertRule, notificationDelivery } = schema

const MINUTE = 60_000
/** When the worker was stopped for no longer than this, it still reports what happened meanwhile */
const CATCH_UP_MS = 3 * 60 * MINUTE
const DEPLOYS_SHOWN = 3

type Stores = Pick<JobContext, 'postgres' | 'clickhouse'>
type Rule = Awaited<ReturnType<typeof enabledRules>>[number]

export const enabledRules = (postgres: Database) =>
  postgres.query.alertRule.findMany({
    where: { enabled: true },
    with: {
      project: { columns: { id: true, slug: true, name: true, healthCheckPaths: true } },
      incidents: { orderBy: { startedAt: 'desc' }, limit: 1 },
    },
  })

type SavedIncident = Rule['incidents'][number]

const toIncident = ({ startedAt, endedAt, peakValue }: SavedIncident): AlertIncident => ({
  start: startedAt.getTime(),
  end: endedAt?.getTime() ?? null,
  peak: peakValue,
})

/** The first minute not decided yet, so late data never repeats an alert that was already sent */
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
  // The period that pushed the value over the limit starts before the moment it went over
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
 * New errors never go "back to normal", so the closing message lists only errors added after the first one.
 * Without any, nothing is sent.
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
  /** Missing for a new incident */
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
    // Too few requests to evaluate for a long time. We cannot tell if it recovered, so close it without a recovery message.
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

/** The incident and its deliveries are saved together, so wherever the worker stops, no incident goes unreported */
const saveChanges = (postgres: Database, rule: Rule, changes: Change[]) =>
  postgres.transaction(async (tx) => {
    const [current] = await tx
      .select({ enabled: alertRule.enabled, watchingSince: alertRule.watchingSince })
      .from(alertRule)
      .where(eq(alertRule.id, rule.id))
      .for('update')
    // The rule was turned off, deleted or changed during the calculation, so this result no longer applies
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
  const points = await measureAlert(stores, rule.project, rule, { from, to, stepMinutes: 1 })
  const changes = await changesOf(stores, rule, points)
  if (changes.length > 0) await saveChanges(stores.postgres, rule, changes)
}

/** Evaluates every enabled rule, then opens or closes incidents and queues the messages */
export const evaluateAlerts: Job = {
  name: 'evaluate-alerts',
  everyMs: 30_000,
  async run({ postgres, clickhouse, log }) {
    const failures: unknown[] = []
    for (const rule of await enabledRules(postgres)) {
      try {
        await evaluateRule({ postgres, clickhouse }, rule, Date.now())
      } catch (error) {
        // A problem with one rule should not stop the others from being evaluated
        log.error('Alert rule evaluation failed', { ruleId: rule.id, error })
        failures.push(error)
      }
    }
    if (failures.length > 0) throw new AggregateError(failures, `Could not evaluate ${failures.length} rules`)
  },
}
