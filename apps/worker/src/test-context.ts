import { createLogger } from '@vitthas/runtime'
import type { createTestDatabases } from '@vitthas/testing'
import type { JobContext } from './job'

type TestDatabases = Awaited<ReturnType<typeof createTestDatabases>>

/** สิ่งที่ scheduler ส่งให้งาน สำหรับเทสต์ที่รันงานทีละรอบเอง */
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
