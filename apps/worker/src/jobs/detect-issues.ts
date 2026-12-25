import type { ClickHouse, CountedProject } from '@vitthas/clickhouse'
import { DEFAULT_SAMPLING_POLICY } from '@vitthas/contracts'
import { type Database, listDeployments, schema } from '@vitthas/postgres'
import { and, eq, gte, ne } from 'drizzle-orm'
import type { DetectContext, Detector, Window } from '../detect/finding'
import { detectRegressions } from '../detect/regressions'
import { detectRepeatedQueries } from '../detect/repeated-queries'
import { detectSlowDependencies } from '../detect/slow-dependencies'
import { saveIssues } from '../issues'
import type { Job } from '../job'

const { issue } = schema

const DAY = 24 * 60 * 60_000
/** Keeps checking whether a worse route has recovered for this long. After that, the values before the deploy are too old to compare. */
const FOLLOW_MS = 7 * DAY

const DETECTORS: Detector[] = [detectRegressions, detectRepeatedQueries, detectSlowDependencies]

const detectAll = async (context: DetectContext, window: Window) =>
  (await Promise.all(DETECTORS.map((detect) => detect(context, window)))).flat()

/** Issues that detectors saved before and that still matter */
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
        // Errors are grouped by their own job
        ne(issue.kind, 'error'),
        gte(issue.lastSeenAt, new Date(since)),
      ),
    )

type Stores = { postgres: Database; clickhouse: ClickHouse }

/** Every issue of a project that the data up to `now` shows */
export async function findIssues({ postgres, clickhouse }: Stores, project: CountedProject, now: number) {
  const [deploys, policy, known] = await Promise.all([
    listDeployments(postgres, project.id, { from: now - FOLLOW_MS - DAY, to: now, limit: 500 }),
    postgres.query.samplingPolicy.findFirst({ where: { projectId: project.id } }),
    knownIssues(postgres, project.id, now - FOLLOW_MS),
  ])
  const context: DetectContext = {
    clickhouse,
    project,
    deploys,
    regressed: new Set(known.flatMap(({ suspectDeploymentId: id }) => id ?? [])),
    slowMs: policy?.slowMs ?? DEFAULT_SAMPLING_POLICY.slowMs,
  }
  const detect = (from: number) => detectAll(context, { from, to: now })
  const found = await detect(now - DAY)

  // Data from before it was marked as resolved is still in the checked period, so check only what came later to see if it is really back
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

/** Compares before and after deploys, finds repeated queries and slow external services, and saves them as issues with evidence */
export const detectIssues: Job = {
  name: 'detect-issues',
  everyMs: 60_000,
  async run({ postgres, clickhouse, log }) {
    const projects = await postgres.query.project.findMany({
      columns: { id: true, healthCheckPaths: true },
    })
    const failures: unknown[] = []
    for (const project of projects) {
      try {
        const findings = await findIssues({ postgres, clickhouse }, project, Date.now())
        await saveIssues(
          postgres,
          findings.map(({ suspect, firstSeen, lastSeen, ...finding }) => ({
            ...finding,
            projectId: project.id,
            suspectDeploymentId: suspect?.id ?? null,
            firstSeenAt: new Date(firstSeen),
            lastSeenAt: new Date(lastSeen),
          })),
        )
      } catch (error) {
        // Bad data in one project should not stop the others from being checked
        log.error('Issue detection failed', { projectId: project.id, error })
        failures.push(error)
      }
    }
    if (failures.length > 0) throw new AggregateError(failures, `Could not check ${failures.length} projects`)
  },
}
