/**
 * เทียบการหา route ที่แย่ลงหลัง deploy กับวิธีที่ใช้กันทั่วไป พิมพ์เป็นตาราง Markdown สำหรับเล่ม
 * สร้างระบบจำลองใหม่หลายวันที่ไม่เคยใช้ปรับเกณฑ์ แล้วส่งผ่านตัวรับจริงเข้าฐานข้อมูลจริง
 *
 *   bun run eval:regressions
 */
import { compareDeploy, sampleRoutes, sidesOf } from '@vitthas/clickhouse'
import type { Deploy } from '@vitthas/contracts'
import { COMPARE_MS, type CompareWindow, routeLabel, type Sample } from '@vitthas/core'
import { createProject, listDeployments } from '@vitthas/postgres'
import { SCENARIOS, type Scenario, simulate } from '@vitthas/simulator'
import { createTestDatabases, startIngest } from '@vitthas/testing'
import { findIssues } from '../src/jobs/detect-issues'

const DAYS = 10
const HOUR = 60 * 60_000
const NOW = Math.floor(Date.now() / HOUR) * HOUR - HOUR / 2

type Kind = 'latency_regression' | 'error_rate_regression'
type Claim = { kind: Kind; service: string; version: string; route: string }
type Run = { scenario: Scenario; projectId: string }

const REGRESSIONS: readonly string[] = ['latency_regression', 'error_rate_regression'] satisfies Kind[]

const db = await createTestDatabases()

async function simulateDays() {
  const { endpoint, stop } = await startIngest(db.env)
  const runs: Run[] = []
  for (let day = 1; day <= DAYS; day++)
    await Promise.all(
      SCENARIOS.map(async (scenario) => {
        const { project, apiKey } = await createProject(db.postgres, { name: `${scenario.name} ${day}` })
        const seed = scenario.seed + day
        await simulate({ scenario, endpoint, apiKey: apiKey.secret, seed, now: NOW })
        runs.push({ scenario, projectId: project.id })
      }),
    )
  await stop()
  return runs
}

type Rule = {
  minimum: number
  /** เลือก trace จากเวอร์ชันที่รันจริง หรือดูแค่ว่าเกิดก่อนหรือหลังเวลา deploy */
  byVersion: boolean
}

const failureRate = ({ count, failures }: Sample) => failures / count

const worseKinds = (before: Sample, after: Sample): Kind[] => [
  ...(after.p95 > before.p95 * 1.2 && after.p95 - before.p95 >= 10 ? ['latency_regression' as const] : []),
  ...(failureRate(after) > failureRate(before) + 0.01 ? ['error_rate_regression' as const] : []),
]

/** เทียบค่าสองชั่วโมงก่อนและหลังตรง ๆ แล้วแจ้งเมื่อเกินเกณฑ์ เหมือนกฎแจ้งเตือนทั่วไป */
async function thresholdClaims(projectId: string, deploy: Deploy, { minimum, byVersion }: Rule) {
  const { clickhouse } = db
  const routes = await compareDeploy(clickhouse, projectId, deploy, { neighbours: [], now: NOW })
  const window: CompareWindow = {
    from: deploy.ts - COMPARE_MS,
    deployedAt: deploy.ts,
    start: deploy.ts,
    to: Math.min(deploy.ts + COMPARE_MS, NOW),
  }
  const sides = byVersion
    ? sidesOf(deploy, window)
    : { before: { from: window.from, to: deploy.ts }, after: { from: deploy.ts, to: window.to } }
  const [before, after] = await Promise.all(
    [sides.before, sides.after].map((side) =>
      sampleRoutes(
        clickhouse,
        projectId,
        deploy,
        routes.map(({ routeId }) => routeId),
        side,
      ),
    ),
  )
  return routes.flatMap((route): Claim[] => {
    const [earlier, later] = [before!.get(route.routeId), after!.get(route.routeId)]
    if (!earlier || !later || Math.min(earlier.count, later.count) < minimum) return []
    const { service, version } = deploy
    return worseKinds(earlier, later).map((kind) => ({ kind, service, version, route: routeLabel(route) }))
  })
}

const threshold = (rule: Rule) => async (projectId: string) => {
  const deploys = await listDeployments(db.postgres, projectId, { from: NOW - 24 * HOUR, to: NOW })
  return (await Promise.all(deploys.map((deploy) => thresholdClaims(projectId, deploy, rule)))).flat()
}

async function vitthas(projectId: string) {
  const findings = await findIssues(db, projectId, NOW)
  return findings.flatMap(({ kind, suspect, evidence }): Claim[] => {
    const metric = evidence.find((item) => item.type === 'metric')
    if (!REGRESSIONS.includes(kind) || !suspect || !metric) return []
    const { service, version } = suspect
    return [{ kind: kind as Kind, service, version, route: metric.label }]
  })
}

const METHODS = {
  'เกินเกณฑ์ ดูแค่เวลา': threshold({ minimum: 1, byVersion: false }),
  'เกินเกณฑ์ ดูแค่เวลา อย่างน้อย 20 คำขอ': threshold({ minimum: 20, byVersion: false }),
  'เกินเกณฑ์ แยกตามเวอร์ชันที่รันจริง อย่างน้อย 20 คำขอ': threshold({ minimum: 20, byVersion: true }),
  '**Vitthas**': vitthas,
}

const keyOf = ({ kind, service, version, route }: Claim) => [kind, service, version, route].join(' ')

async function score(runs: Run[], claimsOf: (projectId: string) => Promise<Claim[]>) {
  let [injected, found, right, wrong] = [0, 0, 0, 0]
  for (const { scenario, projectId } of runs) {
    const problems = scenario.problems.filter(({ kind }) => REGRESSIONS.includes(kind))
    const answers = new Set(problems.map((problem) => keyOf(problem as Claim)))
    // ปัญหาที่ใส่ไว้เบามากพบหรือไม่พบก็ได้ จึงไม่นับในส่วนที่ต้องพบ
    const expected = problems.filter(({ faint }) => !faint).map((problem) => keyOf(problem as Claim))
    const claimed = new Set((await claimsOf(projectId)).map(keyOf))
    const correct = [...claimed].filter((key) => answers.has(key)).length
    injected += expected.length
    found += expected.filter((key) => claimed.has(key)).length
    right += correct
    wrong += claimed.size - correct
  }
  return { injected, found, wrong, precision: right / (right + wrong), perDay: wrong / runs.length }
}

const percent = (ratio: number) => `${(ratio * 100).toFixed(1)}%`

try {
  const runs = await simulateDays()
  console.log(`${runs.length} วันของระบบจำลอง ${SCENARIOS.length} ระบบ\n`)
  console.log('| วิธี | พบปัญหาที่ใส่ไว้ | แจ้งผิด | แจ้งผิดต่อระบบต่อวัน | Precision |')
  console.log('| --- | --- | --- | --- | --- |')
  for (const [name, claimsOf] of Object.entries(METHODS)) {
    const { injected, found, wrong, precision, perDay } = await score(runs, claimsOf)
    console.log(
      `| ${name} | ${found}/${injected} | ${wrong} | ${perDay.toFixed(1)} | ${percent(precision)} |`,
    )
  }
} finally {
  await db.drop()
}
