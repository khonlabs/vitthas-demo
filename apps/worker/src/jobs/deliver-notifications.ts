import { DeliveryError, SEND_TIMEOUT_MS, sendAlert } from '@vitthas/alerts'
import { SmtpSetting, type SmtpSettings } from '@vitthas/contracts'
import { type Database, schema } from '@vitthas/postgres'
import { and, asc, eq, exists, inArray, lte, not, or, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type { Job, JobContext } from '../job'

const { notificationDelivery: delivery } = schema

/** ส่งพร้อมกันครั้งละเท่านี้ หนึ่งรอบจึงจบภายใน SEND_TIMEOUT_MS และ worker ปิดได้ทันเวลา */
const BATCH = 10
/** รวมทุกครั้งราว 2 ชั่วโมงครึ่ง นานกว่านั้นข้อความไม่ทันเหตุการณ์แล้ว */
const MAX_ATTEMPTS = 12
const FIRST_RETRY_MS = 10_000
const LONGEST_RETRY_MS = 30 * 60_000
/** พ้นเวลานี้แล้วยังไม่มีผล แปลว่า worker ที่กำลังส่งหยุดไปกลางคัน */
const LEASE_MS = 2 * SEND_TIMEOUT_MS

const retryAfter = (attempts: number) => Math.min(FIRST_RETRY_MS * 2 ** (attempts - 1), LONGEST_RETRY_MS)

/** หยิบรายการที่ถึงเวลา ข้อความว่ากลับมาปกติต้องรอให้ข้อความแรกของเหตุการณ์เดียวกันไปก่อน */
async function claimDue(postgres: Database, now: number) {
  const first = alias(delivery, 'first')
  const due = postgres
    .select({ id: delivery.id })
    .from(delivery)
    .where(
      and(
        eq(delivery.status, 'pending'),
        lte(delivery.nextAttemptAt, new Date(now)),
        or(
          eq(delivery.event, 'firing'),
          not(
            exists(
              postgres
                .select({ id: first.id })
                .from(first)
                .where(
                  and(
                    eq(first.incidentId, delivery.incidentId),
                    eq(first.event, 'firing'),
                    eq(first.status, 'pending'),
                  ),
                ),
            ),
          ),
        ),
      ),
    )
    .orderBy(asc(delivery.createdAt))
    .limit(BATCH)
    .for('update', { skipLocked: true })
  const claimed = await postgres
    .update(delivery)
    .set({ attempts: sql`${delivery.attempts} + 1`, nextAttemptAt: new Date(now + LEASE_MS) })
    .where(inArray(delivery.id, due))
    .returning({ id: delivery.id })
  if (claimed.length === 0) return []
  return postgres.query.notificationDelivery.findMany({
    where: { id: { in: claimed.map((row) => row.id) } },
    with: { incident: { with: { rule: { columns: { channel: true, target: true } } } } },
  })
}

type Claimed = Awaited<ReturnType<typeof claimDue>>[number]

async function deliver(
  { postgres, publicUrl, log }: JobContext,
  smtp: SmtpSettings | null,
  { id, attempts, notice, incident }: Claimed,
) {
  const finish = (result: Partial<typeof delivery.$inferInsert>) =>
    postgres.update(delivery).set(result).where(eq(delivery.id, id))
  try {
    await sendAlert(incident.rule, id, notice, { smtp, publicUrl })
  } catch (error) {
    log.warn('ส่งการแจ้งเตือนไม่สำเร็จ', { deliveryId: id, attempts, error })
    const lastError = error instanceof DeliveryError ? error.message : 'ระบบส่งข้อความไม่ได้ ดู log ของ worker'
    await finish(
      attempts >= MAX_ATTEMPTS
        ? { status: 'failed', lastError }
        : { nextAttemptAt: new Date(Date.now() + retryAfter(attempts)), lastError },
    )
    return
  }
  await finish({ status: 'sent', sentAt: new Date(), lastError: null })
}

/** ส่งข้อความที่ถึงเวลา ถ้าไม่สำเร็จจะลองใหม่โดยเว้นช่วงนานขึ้น */
export const deliverNotifications: Job = {
  name: 'deliver-notifications',
  everyMs: 5_000,
  async run(context) {
    const claimed = await claimDue(context.postgres, Date.now())
    if (claimed.length === 0) return
    const smtp = await context.settings.read(SmtpSetting)
    await Promise.all(claimed.map((row) => deliver(context, smtp, row)))
  },
}
