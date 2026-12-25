import { context } from '@opentelemetry/api'
import {
  type AnyFunction,
  flush,
  getRuntime,
  safely,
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
  '~adapter': { name: string }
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

/** With one of these, Elysia keeps the answer of the handler also without the SDK */
const KEEPS_ANSWER = ['afterHandle', 'mapResponse', 'afterResponse']

const hasOwnHooks = ({ hooks }: InternalRoute) =>
  KEEPS_ANSWER.some((kind) =>
    (hooks[kind] as { fn: unknown }[] | undefined)?.some(({ fn }) => fn !== keepResponse),
  )

/** Keeps `.trace()` from changing what a handler answers */
const guardAnswer =
  (isNodeAdapter: boolean, routeOf: (request: RequestTrace) => InternalRoute | undefined) =>
  (handler: AnyFunction) =>
    wrapFunction(handler, (call) => {
      const request = currentRequest()
      const answer = call()
      if (!request) return answer
      const guard = (value: unknown) => {
        safely(() => {
          request.stream.hide(value, () => {
            const route = routeOf(request)
            if (route && !hasOwnHooks(route)) request.forgetAnswer()
          })
          if (isNodeAdapter) request.keepStreamType(value)
        })
        return value
      }
      return answer instanceof Promise ? answer.then(guard) : guard(answer)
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
    wrapHandlers(
      internals,
      guardAnswer(internals['~adapter'].name === '@elysiajs/node', ({ method, route }) =>
        route === undefined ? undefined : findRoute(method, route),
      ),
    )
    app.use(
      new Elysia({ name: '@vitthas/elysia' })
        .wrap((handle, request) => (...args: unknown[]) => {
          const requestTrace = safely(() => new RequestTrace(request))
          if (!requestTrace) return handle(...args)
          requests.set(requestTrace.cursor, requestTrace)
          return requestTrace.run(() => handle(...args))
        })
        .onAfterHandle({ as: 'global' }, keepResponse)
        .trace({ as: 'global' }, (lifecycle) => {
          const requestTrace = currentRequest()
          if (!requestTrace) return
          requestTrace.observe(lifecycle.context as Parameters<RequestTrace['observe']>[0])
          safely(() => traceLifecycle(requestTrace, lifecycle, findRoute))
        }),
    )
    return app
  }
}

/** For processes without a web server, such as queue workers. Use it with `traceJob`. */
export const startVitthas = (options?: VitthasOptions) => start('elysia', options)
