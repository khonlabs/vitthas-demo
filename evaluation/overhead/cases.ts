/** From almost no work to a write in a transaction. The same in both frameworks. */
export const ROUTES = ['ping', 'product', 'order', 'create'] as const
export type Route = (typeof ROUTES)[number]

export const VARIANTS = ['none', 'opentelemetry', 'vitthas', 'silent'] as const
/** silent is our SDK while the collector never answers. */
export type Variant = (typeof VARIANTS)[number]

export const APPS = ['elysia-bun', 'nestjs-bun', 'nestjs-node'] as const
export type App = (typeof APPS)[number]

type Latency = { mean: number; p50: number; p95: number; p99: number }

/** The result of one k6 run. */
export type Load = {
  requests: number
  perSecond: number
  /** Wrong answers, plus requests k6 could not start on time. */
  failed: number
  latencyMs: Partial<Record<Route, Latency>>
}

export type Peak = {
  perSecond: number
  failed: number
  /** CPU time of the app per request, over all threads. */
  cpuUs: number
  /** Share of one CPU the app used. Below 1 means something else was the bottleneck. */
  cpuShare: number
  spansPerRequest: number
}

export type Sample = {
  round: number
  app: App
  variant: Variant
  /** Normal load: every route at once, at a constant rate. */
  steady: Pick<Load, 'failed' | 'latencyMs'> & {
    cpuShare: number
    spansPerRequest: number
    bytesPerRequest: number
  }
  /** Full load, one route at a time. */
  peak: Record<Route, Peak>
  memoryMb: number
}

export type OverheadResults = { sdkVersion: string; samples: Sample[] }
