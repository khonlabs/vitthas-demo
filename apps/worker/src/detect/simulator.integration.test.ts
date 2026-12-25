import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { createProject } from '@vitthas/postgres'
import { SCENARIOS, type Scenario, simulate } from '@vitthas/simulator'
import { createTestDatabases } from '@vitthas/testing'
import { findIssues } from '../jobs/detect-issues'
import type { Finding } from './finding'

/*
 * ส่งระบบจำลองผ่าน `ingest` ตัวจริง แล้วเทียบสิ่งที่ตัวตรวจจับพบกับเฉลยใน `packages/simulator`
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
/** นาทีเดียวกันทุกครั้ง การแบ่งข้อมูลเป็นรายชั่วโมงจึงไม่ต่างไปตามเวลาที่รันเทสต์ */
const NOW = Math.floor(Date.now() / HOUR) * HOUR - 30 * MINUTE
const INGEST = join(import.meta.dir, '../../../ingest/src/main.ts')

let db: Awaited<ReturnType<typeof createTestDatabases>>
const projects = new Map<Scenario, string>()

function freePort() {
  const server = Bun.serve({ port: 0, fetch: () => new Response() })
  const { port } = server
  server.stop(true)
  return port
}

beforeAll(async () => {
  db = await createTestDatabases()
  const endpoint = `http://localhost:${freePort()}`
  const ingest = Bun.spawn(['bun', INGEST], {
    env: { ...process.env, ...db.env, INGEST_PORT: new URL(endpoint).port },
    stdout: 'ignore',
  })
  while (!(await fetch(endpoint).catch(() => null))) await Bun.sleep(50)
  await Promise.all(
    SCENARIOS.map(async (scenario) => {
      const { project, apiKey } = await createProject(db.postgres, { name: scenario.name })
      projects.set(scenario, project.id)
      await simulate({ scenario, endpoint, apiKey: apiKey.secret, seed: scenario.seed, now: NOW })
    }),
  )
  // เขียนทุก trace ที่รับไว้ให้ครบก่อนปิด
  ingest.kill()
  await ingest.exited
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

describe.each(SCENARIOS.map((scenario) => [scenario.name, scenario] as const))('%s', (_, scenario) => {
  const findAt = (now: number) => findIssues(db, projects.get(scenario)!, now)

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
