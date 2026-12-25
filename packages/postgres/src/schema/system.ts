import { snakeCase, text, unique, uuid } from 'drizzle-orm/pg-core'
import { time, updatedAt } from './columns'
import { organization } from './organization'

/**
 * Settings of the whole instance, such as SMTP, or of one organization, such as its AI key.
 * Read and write through `createSettings`, which encrypts every value.
 */
export const setting = snakeCase.table(
  'setting',
  {
    /** null for the whole instance */
    organizationId: uuid().references(() => organization.id, { onDelete: 'cascade' }),
    key: text().notNull(),
    value: text().notNull(),
    updatedAt: updatedAt(),
  },
  (table) => [unique().on(table.organizationId, table.key).nullsNotDistinct()],
)

/** The latest result of each background job, to see which one stopped or failed */
export const jobState = snakeCase.table('job_state', {
  name: text().primaryKey(),
  lastStartedAt: time(),
  lastSucceededAt: time(),
  lastError: text(),
})
