/* eslint-disable @typescript-eslint/no-floating-promises -- Elysia's trace listeners return a promise for when that phase starts, and we only need the callback */
import { layerOf, NOTABLE_MS, type RequestLayer, safely, type StepOptions } from '@vitthas/sdk'
import { NATIVE } from '@vitthas/semantics'
import type { InternalRoute, TraceHandler } from 'elysia'
import type { RequestTrace } from './request'

type Lifecycle = Parameters<TraceHandler>[0]
type Phase = Parameters<NonNullable<Parameters<Lifecycle['onHandle']>[0]>>[0]
type Hook = Parameters<NonNullable<Parameters<Phase['onEvent']>[0]>>[0]

/**
 * With at least one hook of this kind, Elysia puts the handler's answer in `context.response` as soon as it has it.
 * It has to be async. In an app that signs its cookies, Elysia writes `await` into the code of every route that has a hook,
 * and without an async one the code does not compile, which ends the app at the first request.
 */
export async function keepResponse() {}

/** These two kinds of hook replace the context with a new object that `.trace()` never gets, so the old context cannot tell who answered */
const REPLACES_CONTEXT = ['mapDerive', 'mapResolve']

/**
 * When a guard answers the request itself, Elysia still reports that the handler started and ended, although it never ran.
 * The difference from a real call is that the context has no answer yet.
 */
function answeredByGuard({ hooks }: InternalRoute, context: object) {
  const { transform = [], beforeHandle = [] } = hooks
  if (beforeHandle.length === 0 || 'response' in context) return false
  return ![...transform, ...beforeHandle].some(({ subType }) => REPLACES_CONTEXT.includes(subType))
}

/** Elysia uses this name for functions without one */
const ANONYMOUS = ['', 'anonymous']
const nameOr = (name: string, fallback: string) => (ANONYMOUS.includes(name) ? fallback : name)

const SCHEMAS = ['body', 'headers', 'params', 'query', 'cookie']

const schemasOf = ({ hooks }: InternalRoute) =>
  SCHEMAS.filter(
    (part) =>
      hooks[part] || hooks.standaloneValidator?.some((schema: Record<string, unknown>) => schema[part]),
  )

const routeKey = (method: string, path: string) => `${method} ${path}`

/** Finds a registered route. Apps can add routes after they start taking requests, so the index is rebuilt when the count changes. */
export function routeIndex(routes: () => InternalRoute[]) {
  let index = new Map<string, InternalRoute>()
  let size = 0
  return (method: string, path: string) => {
    const registered = routes()
    if (registered.length !== size) {
      size = registered.length
      index = new Map(registered.map((route) => [routeKey(route.method, route.path), route]))
    }
    return index.get(routeKey(method, path)) ?? index.get(routeKey('ALL', path))
  }
}

/** Elysia calls listeners in the middle of a request, so an error in one would become the answer of the app */
const quietly =
  <Args extends unknown[]>(listen: (...args: Args) => unknown) =>
  (...args: Args) =>
    void safely(() => listen(...args))

/** Turns the Elysia lifecycle into the common layers */
export function traceLifecycle(
  { cursor, stream }: RequestTrace,
  lifecycle: Lifecycle,
  findRoute: ReturnType<typeof routeIndex>,
) {
  const { context } = lifecycle
  const route = () => findRoute(context.request.method, context.route)
  const stepOf = (name: string, fallback: RequestLayer, native: string): StepOptions => ({
    name: nameOr(name, native),
    layer: layerOf(name, fallback),
    native,
  })

  /** An error during a phase belongs to the step that is open. Elysia reports phases that already ended again with the same error. */
  const watch = (phase: Phase) => phase.onStop(quietly(({ error }) => error && cursor.leave(error)))
  const eachHook = (describe: (hook: Hook) => StepOptions) =>
    quietly((phase: Phase) => {
      phase.onEvent(
        quietly((hook) => {
          if (hook.name === keepResponse.name) return
          cursor.enter(describe(hook))
          hook.onStop(quietly(({ error }) => cursor.leave(error ?? undefined)))
        }),
      )
      watch(phase)
    })
  const middleware = (native: string) => eachHook(({ name }) => stepOf(name, 'middleware', native))

  lifecycle.onRequest(middleware('onRequest hook'))

  lifecycle.onParse(
    quietly((phase) => {
      cursor.enter({ name: 'parse body', layer: 'pipe', native: 'onParse', notableMs: NOTABLE_MS })
      phase.onStop(quietly(({ error }) => cursor.leave(error ?? undefined)))
    }),
  )

  lifecycle.onTransform(
    quietly((phase) => {
      eachHook(({ name, index }) => {
        const isDerive = /derive/i.test(route()?.hooks.transform?.[index]?.subType ?? '')
        return isDerive
          ? stepOf(name, 'middleware', NATIVE.elysia.interceptor)
          : stepOf(name, 'pipe', 'transform')
      })(phase)
      // Elysia checks the schema right after this phase without reporting it. The next phase or an error closes it.
      let done = false
      phase.onStop(
        quietly(({ error }) => {
          const registered = done || error ? undefined : route()
          done = true
          const parts = registered ? schemasOf(registered) : []
          if (parts.length > 0) {
            cursor.enter({ name: `validate ${parts.join(', ')}`, layer: 'pipe', native: NATIVE.elysia.pipe })
          }
        }),
      )
    }),
  )

  lifecycle.onBeforeHandle(
    quietly((phase) => {
      cursor.leave()
      eachHook(({ name, index }) => {
        const isResolve = /resolve/i.test(route()?.hooks.beforeHandle?.[index]?.subType ?? '')
        return stepOf(name, 'guard', isResolve ? 'resolve' : NATIVE.elysia.guard)
      })(phase)
    }),
  )

  lifecycle.onHandle(
    quietly((phase) => {
      stream.start()
      cursor.enter({
        name: nameOr(phase.name, `${context.request.method} ${context.route}`),
        layer: 'handler',
        native: NATIVE.elysia.handler,
      })
      phase.onStop(
        quietly(({ error }) => {
          stream.stop()
          const registered = route()
          if (!error && registered && answeredByGuard(registered, context)) cursor.discard()
          else cursor.leave(error ?? undefined)
        }),
      )
    }),
  )

  lifecycle.onAfterHandle(middleware('onAfterHandle hook'))
  lifecycle.onMapResponse(middleware('mapResponse hook'))
  lifecycle.onError(middleware('onError hook'))
}
