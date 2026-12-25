import type { ClickHouse } from '@vitthas/clickhouse'
import type { Database, Settings } from '@vitthas/postgres'
import type { Logger } from '@vitthas/runtime'

export type JobContext = {
  postgres: Database
  clickhouse: ClickHouse
  settings: Settings
  log: Logger
  /** The worker is shutting down. Jobs waiting for an external service must stop waiting. */
  signal: AbortSignal
  /** Address of the web app, used for links in alert messages */
  publicUrl?: string
}

/**
 * One background job.
 * Traces arrive late and the process can stop halfway, so each run may read the same period again and must get the same result.
 */
export type Job = {
  name: string
  everyMs: number
  run(context: JobContext): Promise<void>
}
