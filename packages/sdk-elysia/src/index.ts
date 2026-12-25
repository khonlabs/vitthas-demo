import { context } from '@opentelemetry/api'
import {
  type AnyFunction,
  flush,
  getRuntime,
  start,
  traceJob,
  traceService,
  type VitthasOptions,
  wrapFunction,
} from '@vitthas/sdk'
import { type AnyElysia, Elysia, type InternalRoute } from 'elysia'
import { keepResponse, routeIndex, traceLifecycle } from './lifecycle'
import { RequestTrace } from './request'

export { flush, traceJob, traceService, type VitthasOptions }

/** Parts of an app that Elysia uses itself and leaves out of its types */
type Internals = {
  getGlobalRoutes: () => InternalRoute[]
  add: (method: string, path: string, handler: unknown, ...rest: unknown[]) => void
}

/** Every route goes through `add`, including those of groups and of plugins that the app uses */
function wrapHandlers(app: Internals, wrap: (handler: AnyFunction) => AnyFunction) {
  const add = app.add.bind(app)
  app.add = (method, path, handler, ...rest) =>
    add(method, path, typeof handler === 'function' ? wrap(handler as AnyFunction) : handler, ...rest)
}

/** Shared by the whole process, because an app and its plugins may each call `vitthas()` */
const requests = new WeakMap<object, RequestTrace>()
const currentRequest = () => requests.get(context.active())

const guardStream = (handler: AnyFunction) =>
  wrapFunction(handler, (call) => {
    const request = currentRequest()
    const answer = call()
    if (!request) return answer
    const hide = (value: unknown) => {
      request.stream.hide(value)
      return value
    }
    return answer instanceof Promise ? answer.then(hide) : hide(answer)
  })

/**
 * Sends every step of an Elysia app to Vitthas. Put it on the first line, because Elysia applies a plugin only to routes that follow.
 *
 * ```ts
 * new Elysia().use(vitthas()).get('/', () => 'ok').listen(3000)
 * ```
 */
export function vitthas(options?: VitthasOptions) {
  start('elysia', options)
  return <App extends AnyElysia>(app: App): App => {
    // Elysia answers in another way once `.trace()` is on, so an app that sends no traces is left as it was
    if (!getRuntime()) return app
    const internals = app as unknown as Internals
    const findRoute = routeIndex(() => internals.getGlobalRoutes())
    wrapHandlers(internals, guardStream)
    app.use(
      new Elysia({ name: '@vitthas/elysia' })
        .wrap((handle, request) => (...args: unknown[]) => {
          const requestTrace = new RequestTrace(request)
          requests.set(requestTrace.cursor, requestTrace)
          return requestTrace.run(() => handle(...args))
        })
        .onAfterHandle({ as: 'global' }, keepResponse)
        .trace({ as: 'global' }, (lifecycle) => {
          const requestTrace = currentRequest()
          if (!requestTrace) return
          requestTrace.observe(lifecycle.context as { route?: string; error?: unknown })
          traceLifecycle(requestTrace, lifecycle, findRoute)
        }),
    )
    return app
  }
}

/** For processes without a web server, such as queue workers. Use it with `traceJob`. */
export const startVitthas = (options?: VitthasOptions) => start('elysia', options)
