import { compareDeploy, type RouteImpact, sampleRoutes } from '@vitthas/clickhouse'
import type { Deploy, Evidence } from '@vitthas/contracts'
import {
  COMPARE_MS,
  judgeErrors,
  judgeLatency,
  ms,
  percent,
  routeLabel,
  type Sample,
  shortHash,
  WARM_UP_MS,
} from '@vitthas/core'
import { newCauses, slowerStep } from './culprit'
import { type DetectContext, type Finding, numbered, type Window } from './finding'

const DAY = 24 * 60 * 60_000

type Kind = Extract<Finding['kind'], 'latency_regression' | 'error_rate_regression'>
/** One route that got worse while a deployed version was running */
type Subject = {
  deploy: Deploy
  impact: RouteImpact
  /** Whether it started with the deploy. Otherwise the first requests on the new version were still fine. */
  isCaused: boolean
}
type Regression = Subject & {
  kind: Kind
  /** How strongly the deploy is tied to the service. Decides between services deployed close together. */
  blame: number
  title: string
  evidence: Evidence[]
  lastSeen: number
}

const STILL_WORSE: Record<Kind, (before: Sample, now: Sample) => boolean> = {
  latency_regression: (before, now) => judgeLatency(before, now) === 'slower',
  error_rate_regression: (before, now) => judgeErrors(before, now) === 'more',
}

async function slower(context: DetectContext, { deploy, impact, isCaused }: Subject) {
  const step = await slowerStep({ ...context, deploy, impact })
  const { before, after, topLayer } = impact
  const sampleSize = { before: before.count, after: after.count }
  return {
    kind: 'latency_regression' as const,
    // The detector of slow external services says this better
    isCovered: topLayer === 'external' && (after.layers.external ?? 0) >= context.slowMs,
    blame: impact.ownDelta,
    title: `${routeLabel(impact)} slowed from ${ms(before.p95)} to ${ms(after.p95)}`,
    evidence: numbered([
      ...(isCaused ? [{ type: 'deployment' as const, deploy }] : []),
      {
        type: 'metric',
        metric: 'p95',
        label: routeLabel(impact),
        unit: 'ms',
        before: before.p95,
        after: after.p95,
        sampleSize,
      },
      {
        type: 'metric',
        metric: 'layer_time',
        label: topLayer,
        unit: 'ms',
        before: before.layers[topLayer] ?? 0,
        after: after.layers[topLayer] ?? 0,
        sampleSize,
      },
      ...(step ? [step] : []),
    ]),
  }
}

async function failing(context: DetectContext, { deploy, impact, isCaused }: Subject) {
  const causes = await newCauses({ ...context, deploy, impact })
  const { before, after } = impact
  const own = causes.filter((cause) => cause.service === deploy.service)
  return {
    kind: 'error_rate_regression' as const,
    // Every error is an issue of its own
    isCovered: causes.length > 0,
    blame: own.reduce((sum, cause) => sum + cause.evidence.count, 0),
    title: `${routeLabel(impact)} failures rose from ${percent(before.errorRate)} to ${percent(after.errorRate)}`,
    evidence: numbered([
      ...(isCaused ? [{ type: 'deployment' as const, deploy }] : []),
      {
        type: 'metric',
        metric: 'error_rate',
        label: routeLabel(impact),
        unit: 'ratio',
        before: before.errorRate,
        after: after.errorRate,
        sampleSize: { before: before.count, after: after.count },
      },
      ...causes.map((cause) => cause.evidence),
    ]),
  }
}

const isWorse = ({ latency, errors }: RouteImpact) => latency === 'slower' || errors === 'more'

/** Only the last deploy before a change can tell that it came later. For an earlier one it may be the effect of the next deploy. */
const isLastBefore = (at: number, deploy: Deploy, deploys: Deploy[]) =>
  !deploys.some(
    ({ environment, ts }) => environment === deploy.environment && ts > deploy.ts && ts < at + WARM_UP_MS,
  )

function subjectsOf(impact: RouteImpact, deploy: Deploy, deploys: Deploy[]): Subject[] {
  const { later } = impact
  const subjects = [{ deploy, impact, isCaused: true }]
  if (later && isLastBefore(later.sides.after.from, deploy, deploys))
    subjects.push({ deploy, impact: later, isCaused: false })
  return subjects.filter((subject) => isWorse(subject.impact))
}

/** The last time it was still worse than before. Null when never seen in the checked period. */
async function lastSeenOf(
  { clickhouse, project, deploys }: DetectContext,
  deploy: Deploy,
  subjects: Subject[],
  { from, to }: Window,
) {
  // The next deploy of the same service may be the fix, so only look at the version running now
  const current = deploys.find((d) => d.service === deploy.service && d.environment === deploy.environment)
  const since = Math.max(from, to - COMPARE_MS, current?.ts ?? 0)
  const routes = [...new Set(subjects.map(({ impact }) => impact.routeId))]
  const recent = await sampleRoutes(clickhouse, project.id, deploy, routes, { from: since, to })
  return ({ kind, isCaused, impact: { routeId, baseline, lastAt, sides } }: Omit<Regression, 'lastSeen'>) => {
    const sample = recent.get(routeId)
    if (sample && STILL_WORSE[kind](baseline, sample)) return sample.lastAt
    return from <= (isCaused ? deploy.ts : sides.after.from) ? lastAt : null
  }
}

async function regressionsOf(context: DetectContext, deploy: Deploy, window: Window): Promise<Regression[]> {
  const { clickhouse, project, deploys } = context
  const impacts = await compareDeploy(clickhouse, project, deploy, {
    neighbours: deploys.map(({ ts }) => ts),
    now: window.to,
  })
  const subjects = impacts.flatMap((impact) => subjectsOf(impact, deploy, deploys))
  if (subjects.length === 0) return []

  const lastSeen = await lastSeenOf(context, deploy, subjects, window)
  const found = await Promise.all(
    subjects.flatMap((subject) =>
      [
        ...(subject.impact.latency === 'slower' ? [slower(context, subject)] : []),
        ...(subject.impact.errors === 'more' ? [failing(context, subject)] : []),
      ].map(async (regression) => ({ ...(await regression), ...subject })),
    ),
  )
  return found.flatMap((regression) => {
    if (!regression.isCaused && regression.isCovered) return []
    const seen = lastSeen(regression)
    return seen === null ? [] : [{ ...regression, lastSeen: seen }]
  })
}

/** Another deploy close by explains the same issue better */
const isBlamedOn = (a: Regression, b: Regression) =>
  a.kind === b.kind &&
  a.isCaused &&
  b.isCaused &&
  a.impact.routeId === b.impact.routeId &&
  Math.abs(a.deploy.ts - b.deploy.ts) < COMPARE_MS &&
  b.blame > a.blame

/** Routes that got slower or failed more often after a deploy, whether or not the deploy did it */
export async function detectRegressions(context: DetectContext, window: Window): Promise<Finding[]> {
  const regressions: Regression[] = []
  for (const deploy of context.deploys)
    if (deploy.ts < window.to && (deploy.ts > window.to - DAY || context.regressed.has(deploy.id)))
      regressions.push(...(await regressionsOf(context, deploy, window)))

  return regressions
    .filter((regression) => !regressions.some((other) => isBlamedOn(regression, other)))
    .map(({ kind, title, evidence, lastSeen, deploy, impact, isCaused }) => ({
      kind,
      fingerprint: shortHash([kind, deploy.id, impact.routeId, ...(isCaused ? [] : ['later'])]),
      title,
      service: deploy.service,
      routeId: impact.routeId,
      evidence,
      suspect: isCaused ? deploy : null,
      firstSeen: impact.firstAt,
      lastSeen,
    }))
}
