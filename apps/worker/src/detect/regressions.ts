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
} from '@vitthas/core'
import { newCauses, slowerStep } from './culprit'
import { type DetectContext, type Finding, numbered, type Window } from './finding'

const DAY = 24 * 60 * 60_000

type Kind = Extract<Finding['kind'], 'latency_regression' | 'error_rate_regression'>
type Regression = {
  kind: Kind
  deploy: Deploy
  impact: RouteImpact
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

async function slower(context: DetectContext, deploy: Deploy, impact: RouteImpact) {
  const step = await slowerStep({ ...context, deploy, impact })
  const { before, after, topLayer } = impact
  const sampleSize = { before: before.count, after: after.count }
  return {
    kind: 'latency_regression' as const,
    blame: impact.ownDelta,
    title: `${routeLabel(impact)} slowed from ${ms(before.p95)} to ${ms(after.p95)}`,
    evidence: numbered([
      { type: 'deployment', deploy },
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

async function failing(context: DetectContext, deploy: Deploy, impact: RouteImpact) {
  const causes = await newCauses({ ...context, deploy, impact })
  const { before, after } = impact
  const own = causes.filter((cause) => cause.service === deploy.service)
  return {
    kind: 'error_rate_regression' as const,
    blame: own.reduce((sum, cause) => sum + cause.evidence.count, 0),
    title: `${routeLabel(impact)} failures rose from ${percent(before.errorRate)} to ${percent(after.errorRate)}`,
    evidence: numbered([
      { type: 'deployment', deploy },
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

/** The last time it was still worse than before the deploy. Null when never seen in the checked period. */
async function lastSeenOf(
  { clickhouse, projectId, deploys }: DetectContext,
  deploy: Deploy,
  impacts: RouteImpact[],
  { from, to }: Window,
) {
  // The next deploy of the same service may be the fix, so only look at the version running now
  const current = deploys.find((d) => d.service === deploy.service && d.environment === deploy.environment)
  const since = Math.max(from, to - COMPARE_MS, current?.ts ?? 0)
  const routes = impacts.map((impact) => impact.routeId)
  const recent = await sampleRoutes(clickhouse, projectId, deploy, routes, { from: since, to })
  return (kind: Kind, { routeId, baseline, lastAt }: RouteImpact) => {
    const sample = recent.get(routeId)
    if (sample && STILL_WORSE[kind](baseline, sample)) return sample.lastAt
    return from <= deploy.ts ? lastAt : null
  }
}

async function regressionsOf(context: DetectContext, deploy: Deploy, window: Window): Promise<Regression[]> {
  const { clickhouse, projectId, deploys } = context
  const impacts = await compareDeploy(clickhouse, projectId, deploy, {
    neighbours: deploys.map(({ ts }) => ts),
    now: window.to,
  })
  const worse = impacts.filter(({ latency, errors }) => latency === 'slower' || errors === 'more')
  if (worse.length === 0) return []

  const lastSeen = await lastSeenOf(context, deploy, worse, window)
  const found = await Promise.all(
    worse.flatMap((impact) =>
      [
        ...(impact.latency === 'slower' ? [slower(context, deploy, impact)] : []),
        ...(impact.errors === 'more' ? [failing(context, deploy, impact)] : []),
      ].map(async (regression) => ({ ...(await regression), deploy, impact })),
    ),
  )
  return found.flatMap((regression) => {
    const seen = lastSeen(regression.kind, regression.impact)
    return seen === null ? [] : [{ ...regression, lastSeen: seen }]
  })
}

/** Another deploy close by explains the same issue better */
const isBlamedOn = (a: Regression, b: Regression) =>
  a.kind === b.kind &&
  a.impact.routeId === b.impact.routeId &&
  Math.abs(a.deploy.ts - b.deploy.ts) < COMPARE_MS &&
  b.blame > a.blame

/** Routes that got slower or failed more often after a deploy */
export async function detectRegressions(context: DetectContext, window: Window): Promise<Finding[]> {
  const regressions: Regression[] = []
  for (const deploy of context.deploys)
    if (deploy.ts < window.to && (deploy.ts > window.to - DAY || context.regressed.has(deploy.id)))
      regressions.push(...(await regressionsOf(context, deploy, window)))

  return regressions
    .filter((regression) => !regressions.some((other) => isBlamedOn(regression, other)))
    .map(({ kind, title, evidence, lastSeen, deploy, impact }) => ({
      kind,
      fingerprint: shortHash([kind, deploy.id, impact.routeId]),
      title,
      service: deploy.service,
      routeId: impact.routeId,
      evidence,
      suspect: deploy,
      firstSeen: impact.firstAt,
      lastSeen,
    }))
}
