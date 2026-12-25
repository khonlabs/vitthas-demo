/** The common layers, in the order a request passes them. The UI knows only this set, so adding a framework needs no UI change. */
export const LAYERS = [
  /** The framework's own time in an HTTP request */
  'request',
  /** One background job, such as a queue message or a cron run */
  'job',
  'middleware',
  'guard',
  'pipe',
  'handler',
  'provider',
  'db',
  'external',
] as const

export type Layer = (typeof LAYERS)[number]

const KNOWN: ReadonlySet<string> = new Set(LAYERS)

export const isLayer = (value: string | undefined): value is Layer => value !== undefined && KNOWN.has(value)
