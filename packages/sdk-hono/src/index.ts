import {
  type AnyFunction,
  endWhenSettled,
  flush,
  getRuntime,
  safely,
  start,
  startStep,
  traceCall,
  traceJob,
  traceService,
  type VitthasOptions,
  wrapFunction,
} from '@vitthas/sdk'
import type { App, Router } from './hono'
import { currentRequest, RequestTrace } from './request'

export { flush, traceJob, traceService, type VitthasOptions }

/** Asks the router of the app, whichever one it is, and times what it finds */
const traceRouter = <R extends Router>(router: R): R =>
  new Proxy(router, {
    get(target, key) {
      const value: unknown = Reflect.get(target, key)
      if (typeof value !== 'function') return value
      if (key !== 'match') return value.bind(target)
      return (...args: Parameters<Router['match']>) => {
        const result = target.match(...args)
        return safely(() => currentRequest()?.trace(result)) ?? result
      }
    },
  })

const endWithAnswer = <T>(requestTrace: RequestTrace, answer: T) =>
  endWhenSettled(requestTrace, answer, (error, response) =>
    requestTrace.end(error, response as Response | undefined),
  )

const traceFetch =
  (fetch: App['fetch']): App['fetch'] =>
  (request, ...rest) => {
    const handle = () => fetch(request, ...rest)
    const requestTrace = safely(() => new RequestTrace(request))
    return traceCall(requestTrace, handle, endWithAnswer)
  }

/** The router does not know the functions given to `onError` and `notFound` */
const traceFallback = <F extends AnyFunction>(handler: F, native: string) =>
  wrapFunction(handler, (call) =>
    traceCall(startStep({ name: handler.name || native, layer: 'middleware', native }), call),
  )

const tracedRouters = new WeakSet<Router>()

function traceApp(app: App) {
  if (!tracedRouters.has(app.router)) {
    app.router = traceRouter(app.router)
    tracedRouters.add(app.router)
  }
  const fetch = app.fetch.bind(app)
  const onError = app.onError.bind(app)
  const notFound = app.notFound.bind(app)
  const basePath = app.basePath.bind(app)
  app.fetch = traceFetch(fetch)
  app.onError = (handler) => onError(traceFallback(handler, 'onError handler'))
  app.notFound = (handler) => notFound(traceFallback(handler, 'notFound handler'))
  // This makes another app with the same router, which may be the one that gets the requests
  app.basePath = (path) => {
    const inner = basePath(path)
    safely(() => traceApp(inner))
    return inner
  }
}

/** Every version of Hono has these, and so do the classes that extend it, such as `OpenAPIHono` */
type HonoApp = { fetch: App['fetch']; router: { match: (method: string, path: string) => unknown } }

/**
 * Sends every step of a Hono app to Vitthas. Routes can be added before or after it.
 *
 * ```ts
 * const app = vitthas(new Hono())
 * ```
 */
export function vitthas<A extends HonoApp>(app: A, options?: VitthasOptions): A {
  start('hono', options)
  // An app that sends no traces is left as it was
  if (getRuntime()) safely(() => traceApp(app as unknown as App))
  return app
}

/** For processes without a web server, such as queue workers. Use it with `traceJob`. */
export const startVitthas = (options?: VitthasOptions) => start('hono', options)
