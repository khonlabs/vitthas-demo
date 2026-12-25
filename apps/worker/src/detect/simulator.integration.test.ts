import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { createProject, schema } from '@vitthas/postgres'
import { SCENARIOS, type Scenario, simulate } from '@vitthas/simulator'
import { createTestDatabases, startIngest } from '@vitthas/testing'
import { eq } from 'drizzle-orm'
import { findIssues } from '../jobs/detect-issues'
import type { Finding } from './finding'

/*
 * ส่งระบบจำลองผ่าน `ingest` ตัวจริง แล้วเทียบสิ่งที่ตัวตรวจจับพบกับเฉลยใน `packages/simulator`
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
/** นาทีเดียวกันทุกครั้ง การแบ่งข้อมูลเป็นรายชั่วโมงจึงไม่ต่างไปตามเวลาที่รันเทสต์ */
const NOW = Math.floor(Date.now() / HOUR) * HOUR - 30 * MINUTE

/** ผู้ใช้ลดการเก็บ trace ได้จากหน้าตั้งค่า ผลตรวจต้องไม่เปลี่ยน */
const KEPT_PERCENTS = [100, 5]
const CASES = KEPT_PERCENTS.flatMap((percent) =>
  SCENARIOS.map((scenario) => ({ name: scenario.name, percent, scenario, projectId: '' })),
)

let db: Awaited<ReturnType<typeof createTestDatabases>>

beforeAll(async () => {
  db = await createTestDatabases()
  const { endpoint, stop } = await startIngest(db.env)
  await Promise.all(
    CASES.map(async (testCase) => {
      const { scenario, percent } = testCase
      const { project, apiKey } = await createProject(db.postgres, { name: scenario.name })
      testCase.projectId = project.id
      await db.postgres
        .update(schema.samplingPolicy)
        .set({ baselinePercent: percent })
        .where(eq(schema.samplingPolicy.projectId, project.id))
      await simulate({ scenario, endpoint, apiKey: apiKey.secret, seed: scenario.seed, now: NOW })
    }),
  )
  await stop()
}, 120_000)
afterAll(() => db.drop())

const describeFinding = ({ kind, service, title, suspect }: Finding) =>
  `${kind} | ${service} ${suspect?.version ?? ''} | ${title}`

const isExpected = (scenario: Scenario, finding: Finding) =>
  scenario.problems.some(
    ({ kind, service, route, version }) =>
      finding.kind === kind &&
      finding.service === service &&
      finding.title.startsWith(`${route} `) &&
      finding.suspect?.version === version,
  )

describe.each(CASES)('$name เมื่อเก็บคำขอปกติ $percent%', (testCase) => {
  const { scenario } = testCase
  const findAt = (now: number) => findIssues(db, testCase.projectId, now)

  test('พบทุกปัญหาที่ซ่อนไว้ พร้อมหลักฐานและ deploy ที่เป็นต้นเหตุ', async () => {
    const found = await findAt(NOW)
    for (const problem of scenario.problems.filter(({ faint }) => !faint)) {
      const matched = found.filter((finding) => isExpected({ ...scenario, problems: [problem] }, finding))
      expect(matched.map(describeFinding), JSON.stringify(problem)).toHaveLength(1)
      expect(matched[0]!.evidence.some((item) => 'traceId' in item)).toBe(true)
    }
  })

  test('ไม่ว่าตรวจตอนไหนของวันก็ไม่พบเรื่องที่ไม่ได้ซ่อนไว้', async () => {
    const times = Array.from({ length: 24 * 2 }, (_, i) => NOW - i * 30 * MINUTE)
    const wrong = new Set<string>()
    for (const now of times)
      for (const finding of await findAt(now))
        if (!isExpected(scenario, finding)) wrong.add(describeFinding(finding))
    expect([...wrong]).toEqual([])
  }, 60_000)
})
