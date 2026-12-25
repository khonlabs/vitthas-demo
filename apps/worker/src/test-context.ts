import { createLogger } from '@vitthas/runtime'
import type { createTestDatabases } from '@vitthas/testing'
import type { JobContext } from './job'

type TestDatabases = Awaited<ReturnType<typeof createTestDatabases>>

/** What the scheduler gives to a job, for tests that run a job one round at a time */
export const testContext = (
  { postgres, clickhouse, settings }: TestDatabases,
  rest: Partial<JobContext> = {},
): JobContext => ({
  postgres,
  clickhouse,
  settings,
  log: createLogger('test'),
  signal: new AbortController().signal,
  ...rest,
})
