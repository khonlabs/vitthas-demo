import { type Estimate, estimate } from '../lib/statistics'
import type { App, Route, Sample, Variant } from './cases'

/** Difference from the app without any SDK in the same round. */
export type Difference = { base: Estimate; value: Estimate; added: Estimate }

export function compareWithNone(
  samples: Sample[],
  app: App,
  variant: Variant,
  read: (sample: Sample) => number,
): Difference {
  const ofApp = samples.filter((sample) => sample.app === app)
  const pairs = ofApp
    .filter((sample) => sample.variant === variant)
    .map((sample) => {
      const base = ofApp.find((other) => other.variant === 'none' && other.round === sample.round)!
      return { base: read(base), value: read(sample) }
    })
  return {
    base: estimate(pairs.map(({ base }) => base)),
    value: estimate(pairs.map(({ value }) => value)),
    added: estimate(pairs.map(({ base, value }) => value - base)),
  }
}

export const READ = {
  latency: (route: Route, point: 'p50' | 'p95' | 'p99') => (sample: Sample) =>
    sample.steady.latencyMs[route]![point],
  cpu: (route: Route) => (sample: Sample) => sample.peak[route].cpuUs,
  /** Requests per second on one full CPU. Computed from CPU per request, because on some routes the database saturates first. */
  capacity: (route: Route) => (sample: Sample) => 1e6 / sample.peak[route].cpuUs,
}
