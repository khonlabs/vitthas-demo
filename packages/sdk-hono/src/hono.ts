/**
 * The parts of Hono that the adapter uses, all of them public. They are written down here and not imported,
 * so the adapter accepts every version, and also an app made by another copy of Hono than the one it would find itself.
 */

/** `c` in a handler. Reading `c.res` would create an answer, so it is left out. */
export type Context = { error?: unknown; req: object }

export type Next = () => Promise<void>

export type Handler = (context: Context, next: Next) => unknown

export type Route = {
  method: string
  path: string
  /** Where the part of the app that has this route was added. Missing before Hono 4.8. */
  basePath?: string
}

/** One function that a request passes, with its path parameters in the form that the router likes */
export type Match = [entry: [handler: Handler, route: Route], params: unknown]

export type Result = [matches: Match[], ...stash: unknown[]]

export type Router = { match: (method: string, path: string) => Result }

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- every app has other bindings
type Rest = any[]

export type App = {
  fetch: (request: Request, ...rest: Rest) => Response | Promise<Response>
  router: Router
  basePath: (path: string) => App
  onError: (handler: (error: Error, context: Context) => unknown) => App
  notFound: (handler: (context: Context) => unknown) => App
}
