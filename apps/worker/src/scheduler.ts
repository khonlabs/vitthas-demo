import { setTimeout as sleep } from 'node:timers/promises'
import { schema } from '@vitthas/postgres'
import type { Job, JobContext } from './job'

const { jobState } = schema

/** Runs each job in a loop without overlapping itself. A failed job does not stop the others and is tried again next time. */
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
      // Stopped halfway because of the shutdown. The next run continues.
      if (error === signal.reason) return
      log.error('Background job failed', { job: job.name, error })
      // The database itself may be the cause, so record as much as possible
      await save(job.name, { lastError: String(error) }).catch(() => {})
    }
  }

  async function loop(job: Job) {
    while (!signal.aborted) {
      await runOnce(job)
      // Shutting down while resting ends the wait at once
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
