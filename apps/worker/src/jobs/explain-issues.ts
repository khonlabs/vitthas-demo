import { connectModel, explain, failureMessage } from '@vitthas/ai'
import { type AiConnection, AiSetting } from '@vitthas/contracts'
import { type Database, schema } from '@vitthas/postgres'
import { eq } from 'drizzle-orm'
import type { Job, JobContext } from '../job'

const { issueExplanation } = schema

/** เซิร์ฟเวอร์ AI ที่รันเองตอบได้ทีละไม่กี่เรื่อง ที่เหลือรอรอบถัดไป */
const AT_ONCE = 3

const waitingIn = (postgres: Database) =>
  postgres.query.issueExplanation.findMany({
    where: { status: 'pending' },
    with: { issue: { columns: { kind: true, title: true } } },
    orderBy: { createdAt: 'asc' },
    limit: AT_ONCE,
  })
type Waiting = Awaited<ReturnType<typeof waitingIn>>[number]
type Outcome = Partial<typeof issueExplanation.$inferInsert>

async function explainOne(
  { id, issue, evidence }: Waiting,
  connection: AiConnection,
  { signal, log }: JobContext,
): Promise<Outcome> {
  const startedAt = performance.now()
  try {
    const { problems, ...explained } = await explain(
      connectModel(connection),
      { ...issue, evidence },
      { signal },
    )
    const tookMs = Math.round(performance.now() - startedAt)
    log.info('AI อธิบายปัญหาแล้ว', { explanation: id, model: connection.model, tookMs, problems })
    return { status: 'ready', ...explained }
  } catch (error) {
    signal.throwIfAborted()
    log.warn('AI อธิบายปัญหาไม่สำเร็จ', { explanation: id, model: connection.model, error })
    return {
      status: 'failed',
      error: failureMessage(error) ?? 'ระบบมีปัญหาระหว่างอธิบาย ลองใหม่อีกครั้ง ถ้ายังไม่หายให้ดู log ของ worker',
    }
  }
}

/**
 * อธิบายปัญหาที่ผู้ใช้ขอไว้ worker ที่หยุดกลางคันทิ้งคำขอไว้เป็น `pending` แล้วทำต่อเมื่อเปิดใหม่
 * แยกจากหน้าเว็บเพราะโมเดลที่รันเองใช้เวลาเป็นนาที ผู้ใช้ปิดหน้าไปก่อนได้
 */
export const explainIssues: Job = {
  name: 'explain-issues',
  everyMs: 2_000,
  async run(context) {
    const { postgres, settings } = context
    const waiting = await waitingIn(postgres)
    if (waiting.length === 0) return

    const connection = await settings.read(AiSetting)
    await Promise.all(
      waiting.map(async (request) => {
        const outcome: Outcome = connection
          ? {
              provider: connection.provider,
              model: connection.model,
              ...(await explainOne(request, connection, context)),
            }
          : { status: 'failed', error: 'ผู้ดูแลระบบยกเลิกการเชื่อมต่อ AI ไปแล้ว' }
        await postgres
          .update(issueExplanation)
          .set({ ...outcome, completedAt: new Date() })
          .where(eq(issueExplanation.id, request.id))
      }),
    )
  },
}
