import { snakeCase, text } from 'drizzle-orm/pg-core'
import { time, updatedAt } from './columns'

/** Settings of the whole system, such as the AI provider and SMTP. Read and written through `createSettings`, which encrypts them. */
export const instanceSetting = snakeCase.table('instance_setting', {
  key: text().primaryKey(),
  value: text().notNull(),
  updatedAt: updatedAt(),
})

/** The latest result of each background job, to see which one stopped or failed */
export const jobState = snakeCase.table('job_state', {
  name: text().primaryKey(),
  lastStartedAt: time(),
  lastSucceededAt: time(),
  lastError: text(),
})
