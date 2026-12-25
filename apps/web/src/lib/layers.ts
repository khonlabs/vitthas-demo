import { type Layer, LayerSchema, type LayerTimes } from '@vitthas/contracts'

export const LAYERS: Record<Layer, { color: string; hint: string }> = {
  request: { color: 'var(--l-request)', hint: "The framework's own time, outside the other layers" },
  job: { color: 'var(--l-job)', hint: "The job runner's own time, outside the other layers" },
  middleware: { color: 'var(--l-middleware)', hint: 'Middleware, interceptors and onRequest hooks' },
  guard: { color: 'var(--l-guard)', hint: 'Permission checks before the handler' },
  pipe: { color: 'var(--l-pipe)', hint: 'Validates and converts the input' },
  handler: { color: 'var(--l-handler)', hint: 'Controllers, route handlers and processors' },
  provider: { color: 'var(--l-provider)', hint: 'Business code in services and repositories' },
  db: { color: 'var(--l-db)', hint: 'Database queries' },
  external: { color: 'var(--l-external)', hint: 'Calls to other services over the network' },
}

export const totalOf = (layers: LayerTimes) => Object.values(layers).reduce((a, b) => a + b, 0)

/** The layers that took time, in the order a request passes through them. */
export const presentLayers = (layers: LayerTimes) =>
  LayerSchema.options.flatMap((layer) => {
    const time = layers[layer] ?? 0
    return time > 0 ? { layer, time } : []
  })
