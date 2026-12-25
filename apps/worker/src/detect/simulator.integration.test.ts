import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import type { CountedProject } from '@vitthas/clickhouse'
import { schema } from '@vitthas/postgres'
import { type Scenario, SCENARIOS, simulate } from '@vitthas/simulator'
import { createTestDatabases, createTestProject, startIngest } from '@vitthas/testing'
import { eq } from 'drizzle-orm'
import { findIssues } from '../jobs/detect-issues'
import type { Finding } from './finding'

/*
 * Sends the simulated systems through the real `ingest`, then compares what the detectors find with the answers in `packages/simulator`
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
/** Always the same minute, so splitting data by hour does not depend on when the test runs */
const NOW = Math.floor(Date.now() / HOUR) * HOUR - 30 * MINUTE

/** Users can keep fewer traces in the settings. The result must not change. */
const KEPT_PERCENTS = [100, 5]
const CASES = KEPT_PERCENTS.flatMap((percent) =>
  SCENARIOS.map((scenario) => ({
    name: scenario.name,
    percent,
    scenario,
    project: undefined as CountedProject | undefined,
  })),
)

let db: Awaited<ReturnType<typeof createTestDatabases>>

beforeAll(async () => {
  db = await createTestDatabases()
  const { endpoint, stop } = await startIngest(db.env)
  await Promise.all(
    CASES.map(async (testCase) => {
      const { scenario, percent } = testCase
      const { project, apiKey } = await createTestProject(db.postgres, scenario.name)
      testCase.project = project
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

describe.each(CASES)('$name when $percent% of normal requests are kept', (testCase) => {
  const { scenario } = testCase
  const findAt = (now: number) => findIssues(db, testCase.project!, now)

  test('finds every hidden issue, with evidence and the deploy that caused it', async () => {
    const found = await findAt(NOW)
    for (const problem of scenario.problems.filter(({ faint }) => !faint)) {
      const matched = found.filter((finding) => isExpected({ ...scenario, problems: [problem] }, finding))
      expect(matched.map(describeFinding), JSON.stringify(problem)).toHaveLength(1)
      expect(matched[0]!.evidence.some((item) => 'traceId' in item)).toBe(true)
    }
  })

  test('finds nothing that was not hidden, whatever the time of day', async () => {
    const times = Array.from({ length: 24 * 2 }, (_, i) => NOW - i * 30 * MINUTE)
    const wrong = new Set<string>()
    for (const now of times)
      for (const finding of await findAt(now))
        if (!isExpected(scenario, finding)) wrong.add(describeFinding(finding))
    expect([...wrong]).toEqual([])
  }, 60_000)
})
