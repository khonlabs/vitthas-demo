import type { Layer } from '@vitthas/semantics'

/** Layers of functions that run before the handler */
export type RequestLayer = Extract<Layer, 'middleware' | 'guard' | 'pipe'>

export type Runtime = {
  framework: string
  /** False when the app has already set up OpenTelemetry, so the SDK controls only the spans it creates */
  ownsProvider: boolean
  layers: Record<string, RequestLayer>
  flush(): Promise<void>
}

/** An app may load the SDK as both ESM and CommonJS. The two copies have to share the same state. */
const KEY = Symbol.for('vitthas.runtime')
const shared = globalThis as { [KEY]?: Runtime }

export const getRuntime = () => shared[KEY]

export const setRuntime = (runtime: Runtime | undefined) => {
  shared[KEY] = runtime
}
