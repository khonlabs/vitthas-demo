import { type AnyFunction, safely } from '@vitthas/sdk'

/** One function that runs at a point of the lifecycle, with what Elysia notes about it */
export type Hook = { fn: AnyFunction; checksum?: number; subType?: string }

/** Written by the app as a function, a list or both. A parser can also be the name of one that Elysia has, such as `json`. */
export type AnyHook = Hook | AnyFunction | string | { fn: string }
export type Hooks = Record<string, unknown>

export type Schemas = Partial<Record<string, unknown>>

export type Route = {
  method: string
  path: string
  /** A function, or a constant answer */
  handler: unknown
  /** Hooks of the route and of everything around it, next to the other settings of the route */
  hooks: Hooks & { standaloneValidator?: Schemas[]; config?: { mount?: unknown }; websocket?: object }
}

export type Plugin = { name?: string; seed?: unknown; dependencies?: Record<string, Plugin[]> }

type HandleError = (context: ElysiaContext, error: unknown, ...rest: unknown[]) => unknown

/** What Elysia hands to every function of the app */
export type ElysiaContext = { request: Request; error?: unknown; body?: unknown }

export type Handle = (request: Request, ...rest: unknown[]) => unknown

/** Parts of an app that Elysia uses itself and leaves out of its types */
export type App = {
  config: { aot?: boolean }
  dependencies: Record<string, Plugin[]>
  event: Hooks
  extender: { macro: Record<string, unknown> }
  singleton: { store: Record<string, unknown> }
  router: {
    history: Route[]
    http: Router
    dynamic: Router
    static: Partial<Record<string, Partial<Record<string, number>>>>
  }
  fetch: Handle
  handleError: HandleError
  add: (method: string, path: string, handler: unknown, hooks?: Hooks, ...rest: unknown[]) => void
  applyMacro: (hooks: Hooks, ...rest: unknown[]) => void
  compile: () => App
  wrap: (wrap: (handle: Handle, request: Request) => Handle) => App
}

type Router = { find: (method: string, path: string) => { store: object } | null }

export type Tracer = {
  /** Puts ours around the handler. The route is known once Elysia has added it. */
  handler: (handler: AnyFunction, route: () => Route | undefined) => AnyFunction
  /** Puts ours around every hook in the object. Called again with the same ones, it leaves them as they are. */
  hooks: (hooks: Hooks) => void
  /** Called with the hooks of a new route, before Elysia adds those of the app around it, to learn when it checks the schemas */
  beforeCheck: (hooks: Hooks, route: () => Route | undefined) => void
  added: (route: Route) => void
  request: (handle: Handle) => Handle
  error: (error: unknown) => void
}

/** Elysia compiles `fetch` on first use. New versions do that in a getter, older ones start with a function that replaces itself. */
function fetchMaker(app: App): () => Handle {
  for (let owner = Object.getPrototypeOf(app); owner; owner = Object.getPrototypeOf(owner)) {
    const getter = Object.getOwnPropertyDescriptor(owner, 'fetch')?.get
    if (getter) return () => getter.call(app) as Handle
  }
  const { fetch } = app
  return () => fetch
}

/**
 * Puts the functions of the app inside ours. Elysia writes code for every route from what it can read about its functions,
 * and ours show the same source, so the code stays the same as without the SDK.
 * `.trace()` would be the official way, but it changes that code: streams are copied, and some errors become others.
 */
export function instrument(app: App, tracer: Tracer) {
  // Read first, so that an unknown version of Elysia fails here and its app is left as it was
  const add = app.add.bind(app)
  const applyMacro = app.applyMacro.bind(app)
  const compile = app.compile.bind(app)
  const makeFetch = fetchMaker(app)
  const seen = new WeakSet<Route>(app.router.history)
  const isCompiled = app.config.aot !== false

  // Every route goes through `add`, including those of groups and of plugins that the app uses
  app.add = (method, path, handler, hooks = {}, ...rest) => {
    const added: { route?: Route } = {}
    const routeOf = () => added.route
    const traced = typeof handler === 'function' ? tracer.handler(handler as AnyFunction, routeOf) : handler
    safely(() => tracer.hooks(app.event))
    // Inside `add`, Elysia puts the hooks of macros into those of the route, and may compile the route right after
    app.applyMacro = (target, ...nested) => {
      applyMacro(target, ...nested)
      if (nested.length > 0) return
      safely(() => {
        tracer.hooks(target)
        // Up to Elysia 1.4.20, a constant answer with all kinds of hooks skips every one of them, so ours must not be the last kind
        if (typeof handler === 'function') tracer.beforeCheck(target, routeOf)
      })
    }
    try {
      add(method, path, traced, hooks, ...rest)
    } finally {
      app.applyMacro = applyMacro
    }
    // A route that replaces another one takes its place in the list
    const { history } = app.router
    const route = [history.at(-1), ...history].find((known) => known && !seen.has(known))
    if (!route) return
    seen.add(route)
    added.route = route
    safely(() => tracer.added(route))
  }

  const setFetch = (fetch: Handle) => {
    // Elysia leaves out `.wrap()` when it does not compile
    const traced = isCompiled ? fetch : tracer.request(fetch)
    Object.defineProperty(app, 'fetch', { configurable: true, get: () => traced, set: setFetch })
  }
  if (isCompiled) app.wrap((handle) => tracer.request(handle))
  app.compile = () => {
    safely(() => tracer.hooks(app.event))
    compile()
    if (!isCompiled) setFetch(app.fetch)
    return app
  }
  Object.defineProperty(app, 'fetch', {
    configurable: true,
    get() {
      safely(() => tracer.hooks(app.event))
      setFetch(makeFetch())
      return app.fetch
    },
    set: setFetch,
  })

  const traceErrors =
    (handleError: HandleError): HandleError =>
    (context, error, ...rest) => {
      tracer.error(error)
      return handleError(context, error, ...rest)
    }
  let handleError = traceErrors(app.handleError)
  // Elysia puts another function here when it compiles, while routes that were compiled before keep the one they got
  Object.defineProperty(app, 'handleError', {
    configurable: true,
    enumerable: true,
    get: () => handleError,
    set: (compiled: HandleError) => {
      handleError = traceErrors(compiled)
    },
  })
}
