import type { Rng } from './random'
import { hex, rngFrom } from './random'
import { HOUR, type Node, type RouteDef, type Scenario } from './scenario'

export type SimSpan = {
  id: string
  parentId: string | null
  node: Node
  /** Time inside the scenario */
  start: number
  duration: number
  failed: boolean
}
export type SimTrace = { id: string; route: RouteDef; status: number; spans: SimSpan[] }

const hasError = (node: Node): boolean => !!node.error || node.children.some(hasError)
const durationOf = (node: Node): number =>
  node.self + node.children.reduce((sum, child) => sum + durationOf(child), 0)

function flatten(root: Node, r: Rng, ts: number): SimSpan[] {
  const spans: SimSpan[] = []
  const visit = (node: Node, parentId: string | null, start: number) => {
    const id = hex(r, 16)
    spans.push({ id, parentId, node, start, duration: durationOf(node), failed: hasError(node) })
    // Most of a step's own time comes before it calls the next step
    let cursor = start + node.self * (node.children.length ? 0.6 : 1)
    for (const child of node.children) {
      visit(child, id, cursor)
      cursor += durationOf(child)
    }
  }
  visit(root, null, ts)
  return spans
}

/** Busy during the day, quiet at 3 am */
const load = (ts: number) => {
  const hour = ((ts + 7 * HOUR) % (24 * HOUR)) / HOUR
  return 0.62 - 0.38 * Math.cos(((hour - 3) / 24) * 2 * Math.PI)
}

export const versionAt = (scenario: Scenario, service: string, ts: number) =>
  scenario.deploys.findLast((d) => d.service === service && d.ts <= ts)?.version ??
  scenario.services[service]?.version ??
  ''

/** The same seed always gives the same data, so tests can be repeated */
export function createGenerator(scenario: Scenario, seed = scenario.seed) {
  const r = rngFrom(seed)
  const weights = scenario.routes.reduce((sum, route) => sum + route.weight, 0)
  const pickRoute = () => {
    let remaining = r() * weights
    for (const route of scenario.routes) {
      remaining -= route.weight
      if (remaining < 0) return route
    }
    return scenario.routes[0]!
  }
  return {
    /** When requests arrive in a period, oldest first */
    times(from: number, to: number, count: number) {
      const times: number[] = []
      while (times.length < count) {
        const ts = from + r() * (to - from)
        if (r() < load(ts)) times.push(ts)
      }
      return times.sort((a, b) => a - b)
    },
    trace(ts: number): SimTrace {
      const route = pickRoute()
      const { root, status } = route.build({
        r,
        ts,
        label: route.method === 'JOB' ? route.path : `${route.method} ${route.path}`,
        after: (deployId) =>
          ts >= (scenario.deploys.find((d) => d.id === deployId)?.ts ?? Number.POSITIVE_INFINITY),
      })
      return { id: hex(r, 32), route, status, spans: flatten(root, r, ts) }
    },
  }
}
export type Generator = ReturnType<typeof createGenerator>
