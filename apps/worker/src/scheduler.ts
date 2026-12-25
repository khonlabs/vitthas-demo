import { setTimeout as sleep } from 'node:timers/promises'
import { schema } from '@vitthas/postgres'
import type { Job, JobContext } from './job'

const { jobState } = schema

/** รันงานแต่ละอย่างวนไปโดยไม่ซ้อนรอบ งานที่ล้มเหลวไม่ทำให้งานอื่นหยุด และลองใหม่ในรอบถัดไป */
export function startScheduler(jobs: Job[], resources: Omit<JobContext, 'signal'>) {
  const { postgres, log } = resources
  const stopping = new AbortController()
  const { signal } = stopping
  const context: JobContext = { ...resources, signal }

  const save = (name: string, state: Partial<typeof jobState.$inferInsert>) =>
    postgres
      .insert(jobState)
      .values({ name, ...state })
      .onConflictDoUpdate({ target: jobState.name, set: state })

  async function runOnce(job: Job) {
    try {
      await save(job.name, { lastStartedAt: new Date() })
      await job.run(context)
      await save(job.name, { lastSucceededAt: new Date(), lastError: null })
    } catch (error) {
      // หยุดกลางคันเพราะกำลังปิด รอบหน้าทำต่อได้
      if (error === signal.reason) return
      log.error('งานเบื้องหลังล้มเหลว', { job: job.name, error })
      // ฐานข้อมูลเองอาจเป็นสาเหตุ จึงบันทึกเท่าที่ทำได้
      await save(job.name, { lastError: String(error) }).catch(() => {})
    }
  }

  async function loop(job: Job) {
    while (!signal.aborted) {
      await runOnce(job)
      // ปิดระหว่างพักคือเลิกรอทันที
      await sleep(job.everyMs, null, { signal }).catch(() => {})
    }
  }

  const running = Promise.all(jobs.map(loop))
  return {
    async stop() {
      stopping.abort()
      await running
    },
  }
}
