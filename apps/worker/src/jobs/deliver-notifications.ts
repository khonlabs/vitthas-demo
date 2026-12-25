import { DeliveryError, SEND_TIMEOUT_MS, sendAlert } from '@vitthas/alerts'
import { SmtpSetting, type SmtpSettings } from '@vitthas/contracts'
import { type Database, schema } from '@vitthas/postgres'
import { and, asc, eq, exists, inArray, lte, not, or, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type { Job, JobContext } from '../job'

const { notificationDelivery: delivery } = schema

/** Sends this many at a time, so a round ends within SEND_TIMEOUT_MS and the worker can stop in time */
const BATCH = 10
/** Adds up to over 2 hours. Later than that, the message is old news. */
const MAX_ATTEMPTS = 12
const FIRST_RETRY_MS = 10_000
const LONGEST_RETRY_MS = 30 * 60_000
/** No result after this long means the worker that was sending stopped halfway */
const LEASE_MS = 2 * SEND_TIMEOUT_MS

const retryAfter = (attempts: number) => Math.min(FIRST_RETRY_MS * 2 ** (attempts - 1), LONGEST_RETRY_MS)

/** Picks deliveries that are due. A recovery message waits until the first message of the same incident is out. */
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
    log.warn('Alert delivery failed', { deliveryId: id, attempts, error })
    const lastError =
      error instanceof DeliveryError
        ? error.message
        : "The system couldn't send the message. Check the worker log."
    await finish(
      attempts >= MAX_ATTEMPTS
        ? { status: 'failed', lastError }
        : { nextAttemptAt: new Date(Date.now() + retryAfter(attempts)), lastError },
    )
    return
  }
  await finish({ status: 'sent', sentAt: new Date(), lastError: null })
}

/** Sends messages that are due. Failed ones are retried with longer and longer pauses. */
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
