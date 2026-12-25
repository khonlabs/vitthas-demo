import { type AlertStores, measureAlert, startOfMinute } from '@vitthas/alerts'
import type { AlertCondition, AlertDelivery, AlertInput, AlertPreview, AlertRule } from '@vitthas/contracts'
import { incidentsOf } from '@vitthas/core'
import { type Database, schema } from '@vitthas/postgres'
import { and, eq, inArray, isNull } from 'drizzle-orm'

const { alertIncident, alertRule, notificationDelivery } = schema

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
/** ละเอียดพอให้เห็นช่วงที่เกินเกณฑ์โดยไม่ต้องอ่านทุกนาทีของทุกกฎ */
const CHART_STEP_MINUTES = 5

type Chart = Pick<AlertRule, 'current' | 'series'>

/**
 * ค่าตลอด 24 ชั่วโมงและค่าล่าสุด
 * จุดของกราฟอยู่ตามนาฬิกา เส้นจึงไม่ขยับย้อนหลังทุกครั้งที่รีเฟรช
 */
async function chartOf(
  stores: AlertStores,
  projectId: string,
  condition: AlertCondition,
  now: number,
): Promise<Chart> {
  const { metric, windowMinutes } = condition
  const stepMinutes = metric === 'newError' ? windowMinutes : CHART_STEP_MINUTES
  const stepMs = stepMinutes * MINUTE
  const lastStep = Math.floor(now / stepMs) * stepMs
  // ข้อผิดพลาดใหม่เป็นแท่งที่ไม่ซ้อนกัน จึงวัดตอนจบของแต่ละแท่ง แต่บอกเวลาเริ่ม
  const shift = metric === 'newError' ? stepMs - MINUTE : 0
  const to = startOfMinute(now)
  const [points, [latest]] = await Promise.all([
    measureAlert(stores, projectId, condition, {
      from: lastStep + shift - DAY + (metric === 'newError' ? stepMs : 0),
      to: lastStep + shift,
      stepMinutes,
    }),
    measureAlert(stores, projectId, condition, { from: to, to, stepMinutes: 1 }),
  ])
  const series = points.map(({ ts, value }) => ({ ts: ts - shift, value }))
  if (metric !== 'newError' && to > lastStep) series.push(latest!)
  return { current: latest!.value, series }
}

/** ผลที่กฎนี้จะให้ถ้ามีมาตั้งแต่ 24 ชั่วโมงก่อน ประเมินทุกนาทีด้วยเกณฑ์เดียวกับ worker */
export async function previewAlert(
  stores: AlertStores,
  projectId: string,
  condition: AlertCondition,
  now = Date.now(),
): Promise<AlertPreview> {
  const to = startOfMinute(now)
  const [chart, points] = await Promise.all([
    chartOf(stores, projectId, condition, now),
    measureAlert(stores, projectId, condition, { from: to - DAY, to, stepMinutes: 1 }),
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

/** กฎของโปรเจกต์จากใหม่ไปเก่า พร้อมค่าย้อนหลังและเหตุการณ์ที่แจ้งจริง */
export async function listAlerts(
  stores: AlertStores,
  projectId: string,
  now = Date.now(),
): Promise<AlertRule[]> {
  const rules = await stores.postgres.query.alertRule.findMany({
    where: { projectId },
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
          ...(await chartOf(stores, projectId, condition, now)),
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

/** จำนวนกฎที่กำลังแจ้งเตือน ทุกหน้าแสดงในเมนู จึงไม่คำนวณกราฟไปด้วย */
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

/** เงื่อนไขเดิมใช้ไม่ได้แล้ว เหตุการณ์ที่ค้างจบทันที และข้อความที่ยังส่งไม่ถึงไม่ถูกส่งตามมา */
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

/** เปิดหรือปิดกฎ ได้ `false` เมื่อโปรเจกต์นี้ไม่มีกฎนั้น */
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
 * แก้กฎ ได้ `false` เมื่อโปรเจกต์นี้ไม่มีกฎนั้น
 * เปลี่ยนเงื่อนไขแล้วเริ่มเฝ้าใหม่ ส่วนชื่อและปลายทางเปลี่ยนได้โดยเหตุการณ์ที่เปิดอยู่ไม่สะดุด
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
    // เหตุผลที่แก้ปลายทางมักเป็นเพราะส่งไม่ถึง จึงไม่ต้องรอรอบลองใหม่ของปลายทางเดิม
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
