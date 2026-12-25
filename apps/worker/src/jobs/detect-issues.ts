import type { ClickHouse } from '@vitthas/clickhouse'
import { DEFAULT_SAMPLING_POLICY } from '@vitthas/contracts'
import { type Database, listDeployments, schema } from '@vitthas/postgres'
import { and, eq, gte, inArray } from 'drizzle-orm'
import type { DetectContext, Detector, Window } from '../detect/finding'
import { detectRegressions } from '../detect/regressions'
import { detectRepeatedQueries } from '../detect/repeated-queries'
import { detectSlowDependencies } from '../detect/slow-dependencies'
import { saveIssues } from '../issues'
import type { Job } from '../job'

const { issue } = schema

const DAY = 24 * 60 * 60_000
/** ดูต่อว่า route ที่แย่ลงดีขึ้นหรือยังไม่เกินเท่านี้ หลังจากนั้นค่าก่อน deploy เก่าเกินจะใช้เทียบ */
const FOLLOW_MS = 7 * DAY

const DETECTORS: Detector[] = [detectRegressions, detectRepeatedQueries, detectSlowDependencies]

const detectAll = async (context: DetectContext, window: Window) =>
  (await Promise.all(DETECTORS.map((detect) => detect(context, window)))).flat()

/** ปัญหาที่ตัวตรวจจับเคยบันทึกไว้และยังเกี่ยวข้องอยู่ */
const knownIssues = (postgres: Database, projectId: string, since: number) =>
  postgres
    .select({
      kind: issue.kind,
      fingerprint: issue.fingerprint,
      resolvedAt: issue.resolvedAt,
      suspectDeploymentId: issue.suspectDeploymentId,
    })
    .from(issue)
    .where(
      and(
        eq(issue.projectId, projectId),
        inArray(issue.kind, [
          'latency_regression',
          'error_rate_regression',
          'repeated_query',
          'slow_dependency',
        ]),
        gte(issue.lastSeenAt, new Date(since)),
      ),
    )

type Stores = { postgres: Database; clickhouse: ClickHouse }

/** ปัญหาทั้งหมดของโปรเจกต์ที่เห็นได้จากข้อมูลถึงเวลา `now` */
export async function findIssues({ postgres, clickhouse }: Stores, projectId: string, now: number) {
  const [deploys, policy, known] = await Promise.all([
    listDeployments(postgres, projectId, { from: now - FOLLOW_MS - DAY, to: now, limit: 500 }),
    postgres.query.samplingPolicy.findFirst({ where: { projectId } }),
    knownIssues(postgres, projectId, now - FOLLOW_MS),
  ])
  const context: DetectContext = {
    clickhouse,
    projectId,
    deploys,
    regressed: new Set(known.flatMap(({ suspectDeploymentId: id }) => id ?? [])),
    slowMs: policy?.slowMs ?? DEFAULT_SAMPLING_POLICY.slowMs,
  }
  const detect = (from: number) => detectAll(context, { from, to: now })
  const found = await detect(now - DAY)

  // ข้อมูลก่อนกดว่าแก้แล้วยังอยู่ในช่วงที่ตรวจ จึงตรวจซ้ำเฉพาะข้อมูลหลังจากนั้นว่ากลับมาเกิดจริง
  const resolvedAt = new Map(
    known.flatMap((row) => {
      const at = row.resolvedAt?.getTime() ?? 0
      return at > now - DAY ? [[row.fingerprint, at] as const] : []
    }),
  )
  const settled = found.filter((finding) => !resolvedAt.has(finding.fingerprint))
  const recurred = await Promise.all(
    [...new Set(resolvedAt.values())].map(async (from) =>
      (await detect(from)).filter((finding) => resolvedAt.get(finding.fingerprint) === from),
    ),
  )
  return [...settled, ...recurred.flat()]
}

/** เทียบก่อนและหลัง deploy หา query ซ้ำ และหาบริการภายนอกที่ช้า แล้วบันทึกเป็นปัญหาพร้อมหลักฐาน */
export const detectIssues: Job = {
  name: 'detect-issues',
  everyMs: 60_000,
  async run({ postgres, clickhouse, log }) {
    const projects = await postgres.select({ id: schema.project.id }).from(schema.project)
    const failures: unknown[] = []
    for (const { id: projectId } of projects) {
      try {
        const findings = await findIssues({ postgres, clickhouse }, projectId, Date.now())
        await saveIssues(
          postgres,
          findings.map(({ suspect, firstSeen, lastSeen, ...finding }) => ({
            ...finding,
            projectId,
            suspectDeploymentId: suspect?.id ?? null,
            firstSeenAt: new Date(firstSeen),
            lastSeenAt: new Date(lastSeen),
          })),
        )
      } catch (error) {
        // ข้อมูลของโปรเจกต์หนึ่งมีปัญหา ไม่ควรทำให้โปรเจกต์อื่นไม่ถูกตรวจ
        log.error('ตรวจหาปัญหาไม่สำเร็จ', { projectId, error })
        failures.push(error)
      }
    }
    if (failures.length > 0) throw new AggregateError(failures, `ตรวจไม่สำเร็จ ${failures.length} โปรเจกต์`)
  },
}
