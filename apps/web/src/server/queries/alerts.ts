import { type AlertStores, measureAlert, startOfMinute } from '@vitthas/alerts'
import type { CountedProject } from '@vitthas/clickhouse'
import type { AlertCondition, AlertDelivery, AlertInput, AlertPreview, AlertRule } from '@vitthas/contracts'
import { incidentsOf } from '@vitthas/core'
import { type Database, schema } from '@vitthas/postgres'
import { and, eq, inArray, isNull } from 'drizzle-orm'

const { alertIncident, alertRule, notificationDelivery } = schema

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
/** Fine enough to show when the limit was passed, without reading every minute of every rule. */
const CHART_STEP_MINUTES = 5

type Chart = Pick<AlertRule, 'current' | 'series'>

/**
 * The values of the last 24 hours, and the latest one.
 * Points sit on clock times, so the line doesn't shift on every refresh.
 */
async function chartOf(
  stores: AlertStores,
  project: CountedProject,
  condition: AlertCondition,
  now: number,
): Promise<Chart> {
  const { metric, windowMinutes } = condition
  const stepMinutes = metric === 'newError' ? windowMinutes : CHART_STEP_MINUTES
  const stepMs = stepMinutes * MINUTE
  const lastStep = Math.floor(now / stepMs) * stepMs
  // New errors are in buckets that don't overlap, so measure at the end of each but report its start
  const shift = metric === 'newError' ? stepMs - MINUTE : 0
  const to = startOfMinute(now)
  const [points, [latest]] = await Promise.all([
    measureAlert(stores, project, condition, {
      from: lastStep + shift - DAY + (metric === 'newError' ? stepMs : 0),
      to: lastStep + shift,
      stepMinutes,
    }),
    measureAlert(stores, project, condition, { from: to, to, stepMinutes: 1 }),
  ])
  const series = points.map(({ ts, value }) => ({ ts: ts - shift, value }))
  if (metric !== 'newError' && to > lastStep) series.push(latest!)
  return { current: latest!.value, series }
}

/** What this rule would have done over the last 24 hours, evaluated every minute with the worker's own logic. */
export async function previewAlert(
  stores: AlertStores,
  project: CountedProject,
  condition: AlertCondition,
  now = Date.now(),
): Promise<AlertPreview> {
  const to = startOfMinute(now)
  const [chart, points] = await Promise.all([
    chartOf(stores, project, condition, now),
    measureAlert(stores, project, condition, { from: to - DAY, to, stepMinutes: 1 }),
  ])
  const incidents = incidentsOf(points, condition).reverse()
  return { condition, ...chart, incidents, firing: incidents[0]?.end === null }
}

type SavedDelivery = typeof notificationDelivery.$inferSelect

const toDelivery = ({ event, status, sentAt, nextAttemptAt, lastError }: SavedDelivery): AlertDelivery => ({
  event,
  status,
  sentAt: sentAt?.getTime() ?? null,
  nextAttemptAt: status === 'pending' ? nextAttemptAt.getTime() : null,
  error: lastError,
})

/** The project's rules, newest first, with past values and the incidents that were really alerted. */
export async function listAlerts(
  stores: AlertStores,
  project: CountedProject,
  now = Date.now(),
): Promise<AlertRule[]> {
  const rules = await stores.postgres.query.alertRule.findMany({
    where: { projectId: project.id },
    orderBy: { createdAt: 'desc' },
    with: {
      incidents: {
        where: { OR: [{ endedAt: { isNull: true } }, { endedAt: { gte: new Date(now - DAY) } }] },
        orderBy: { startedAt: 'desc' },
        with: { deliveries: { orderBy: { createdAt: 'desc' }, limit: 1 } },
      },
    },
  })
  return Promise.all(
    rules.map(
      async ({
        id,
        name,
        metric,
        routeId,
        threshold,
        windowMinutes,
        channel,
        target,
        enabled,
        incidents,
      }) => {
        const condition = { metric, routeId, threshold, windowMinutes }
        const [delivery] = incidents.flatMap((incident) => incident.deliveries)
        return {
          id,
          name,
          ...condition,
          channel,
          target,
          enabled,
          ...(await chartOf(stores, project, condition, now)),
          firing: incidents.some((incident) => incident.endedAt === null),
          incidents: incidents.map(({ startedAt, endedAt, peakValue }) => ({
            start: startedAt.getTime(),
            end: endedAt?.getTime() ?? null,
            peak: peakValue,
          })),
          delivery: delivery ? toDelivery(delivery) : null,
        }
      },
    ),
  )
}

/** The number of rules firing. Every page shows it in the menu, so this doesn't compute charts. */
export async function countFiring(postgres: Database, projectId: string) {
  const rows = await postgres
    .select({ id: alertIncident.id })
    .from(alertIncident)
    .innerJoin(alertRule, eq(alertRule.id, alertIncident.ruleId))
    .where(and(eq(alertRule.projectId, projectId), isNull(alertIncident.endedAt)))
  return rows.length
}

export const createAlert = (postgres: Database, projectId: string, userId: string, input: AlertInput) =>
  postgres.insert(alertRule).values({ ...input, projectId, createdBy: userId })

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

const incidentsOfRule = (tx: Transaction, ruleId: string) =>
  tx.select({ id: alertIncident.id }).from(alertIncident).where(eq(alertIncident.ruleId, ruleId))

/** The old condition no longer applies, so open incidents end now and unsent messages are dropped. */
async function stopWatching(tx: Transaction, ruleId: string) {
  await tx
    .delete(notificationDelivery)
    .where(
      and(
        eq(notificationDelivery.status, 'pending'),
        inArray(notificationDelivery.incidentId, incidentsOfRule(tx, ruleId)),
      ),
    )
  await tx
    .update(alertIncident)
    .set({ endedAt: new Date() })
    .where(and(eq(alertIncident.ruleId, ruleId), isNull(alertIncident.endedAt)))
}

/** Turns a rule on or off. Returns `false` when the project has no such rule. */
export const setAlertEnabled = (postgres: Database, projectId: string, id: string, enabled: boolean) =>
  postgres.transaction(async (tx) => {
    const [rule] = await tx
      .update(alertRule)
      .set({ enabled, ...(enabled && { watchingSince: new Date() }) })
      .where(and(eq(alertRule.id, id), eq(alertRule.projectId, projectId)))
      .returning({ id: alertRule.id })
    if (rule && !enabled) await stopWatching(tx, id)
    return !!rule
  })

const CONDITION = ['metric', 'routeId', 'threshold', 'windowMinutes'] as const

/**
 * Updates a rule. Returns `false` when the project has no such rule.
 * Changing the condition starts watching over. The name and destination can change without disturbing an open incident.
 */
export const updateAlert = (postgres: Database, projectId: string, id: string, input: AlertInput) =>
  postgres.transaction(async (tx) => {
    const [saved] = await tx
      .select()
      .from(alertRule)
      .where(and(eq(alertRule.id, id), eq(alertRule.projectId, projectId)))
      .for('update')
    if (!saved) return false
    const now = new Date()
    const conditionChanged = CONDITION.some((key) => saved[key] !== input[key])
    await tx
      .update(alertRule)
      .set({ ...input, ...(conditionChanged && { watchingSince: now }) })
      .where(eq(alertRule.id, id))
    if (conditionChanged) await stopWatching(tx, id)
    // People usually change the destination because delivery failed, so don't wait for the old one's next retry
    else if (saved.channel !== input.channel || saved.target !== input.target)
      await tx
        .update(notificationDelivery)
        .set({ attempts: 0, nextAttemptAt: now, lastError: null })
        .where(
          and(
            eq(notificationDelivery.status, 'pending'),
            inArray(notificationDelivery.incidentId, incidentsOfRule(tx, id)),
          ),
        )
    return true
  })

export async function deleteAlert(postgres: Database, projectId: string, id: string) {
  const deleted = await postgres
    .delete(alertRule)
    .where(and(eq(alertRule.id, id), eq(alertRule.projectId, projectId)))
    .returning({ id: alertRule.id })
  return deleted.length > 0
}
