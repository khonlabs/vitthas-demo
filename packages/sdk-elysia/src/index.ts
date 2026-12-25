import { context } from '@opentelemetry/api'
import { flush, getRuntime, start, traceJob, traceService, type VitthasOptions } from '@vitthas/sdk'
import { Elysia, type InternalRoute } from 'elysia'
import { keepResponse, routeIndex, traceLifecycle } from './lifecycle'
import { RequestTrace } from './request'

export { flush, traceJob, traceService, type VitthasOptions }

/** Elysia binds these methods to the app that calls `.use()` when it merges the plugin */
type Mounted = { getGlobalRoutes?: () => InternalRoute[] }

/**
 * Sends every step of an Elysia app to Vitthas. Put it on the first line, because Elysia applies a plugin only to routes that follow.
 *
 * ```ts
 * new Elysia().use(vitthas()).get('/', () => 'ok').listen(3000)
 * ```
 */
export function vitthas(options?: VitthasOptions) {
  start('elysia', options)
  const requests = new WeakMap<object, RequestTrace>()
  const plugin = new Elysia({ name: '@vitthas/elysia' })
  const findRoute = routeIndex(() => (plugin as unknown as Mounted).getGlobalRoutes?.() ?? [])
  return plugin
    .wrap((handle, request) => {
      if (!getRuntime()) return handle
      return (...args: unknown[]) => {
        const requestTrace = new RequestTrace(request)
        requests.set(requestTrace.cursor, requestTrace)
        return requestTrace.run(() => handle(...args))
      }
    })
    .onAfterHandle({ as: 'global' }, keepResponse)
    .trace({ as: 'global' }, (lifecycle) => {
      const requestTrace = requests.get(context.active())
      if (!requestTrace) return
      requestTrace.observe(lifecycle.context as { route?: string; error?: unknown })
      traceLifecycle(requestTrace, lifecycle, findRoute)
    })
}

/** For processes without a web server, such as queue workers. Use it with `traceJob`. */
export const startVitthas = (options?: VitthasOptions) => start('elysia', options)
