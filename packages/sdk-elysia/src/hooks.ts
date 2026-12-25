import {
  type AnyFunction,
  layerOf,
  NOTABLE_MS,
  type RequestLayer,
  safely,
  type Step,
  type StepOptions,
} from '@vitthas/sdk'
import { FW, NATIVE } from '@vitthas/semantics'
import { ParseError } from 'elysia'
import type { AnyHook, App, ElysiaContext, Hook, Hooks, Route } from './app'
import { addedKeys, type HookLabel, hookLabels } from './hook-names'
import { type Call, currentRequest, isStatus } from './request'

type Kind = Pick<Call, 'isBeforeBody' | 'answers' | 'rejects'> & {
  layer: RequestLayer
  native: string
  notableMs?: number
}

const isAnswer = (value: unknown) => value !== undefined

const KINDS: Record<string, Kind> = {
  request: {
    layer: 'middleware',
    native: NATIVE.elysia.middleware,
    isBeforeBody: true,
    answers: isAnswer,
  },
  // A parser runs for every content type, and mostly finds that the body is not for it
  parse: {
    layer: 'pipe',
    native: 'onParse',
    isBeforeBody: true,
    // Whatever a parser throws, Elysia tells the caller that the body was wrong
    rejects: (error) => new ParseError(error as Error),
    notableMs: NOTABLE_MS,
  },
  transform: { layer: 'pipe', native: 'transform', answers: isStatus },
  beforeHandle: { layer: 'guard', native: NATIVE.elysia.guard, answers: isAnswer },
  afterHandle: { layer: 'middleware', native: 'onAfterHandle hook' },
  mapResponse: { layer: 'middleware', native: 'mapResponse hook' },
  error: { layer: 'middleware', native: 'onError hook' },
  afterResponse: { layer: 'middleware', native: 'onAfterResponse hook' },
}

const derive: Kind = { layer: 'middleware', native: NATIVE.elysia.interceptor, answers: isStatus }
const resolve: Kind = { layer: 'guard', native: 'resolve', answers: isStatus }

/** Elysia keeps these with the hooks of another kind. What they return is added to the context. */
const SUB_KINDS: Record<string, Kind> = { derive, mapDerive: derive, resolve, mapResolve: resolve }

/** Our function around one of the app, and that one */
const originals = new WeakMap<object, AnyFunction>()

export type Around = (run: () => unknown, context: ElysiaContext) => unknown

/** Elysia decides how to call a function from its source text and its constructor, so ours shows those of the original */
export function surround(fn: AnyFunction, around: Around): AnyFunction {
  // An app and its plugin can both use the SDK, and only the last one knows the whole route
  const original = originals.get(fn) ?? fn
  const ours = new Proxy(original, {
    apply: (_, self, args) => around(() => Reflect.apply(original, self, args), args[0] as ElysiaContext),
    get: (_, key) => (key === 'toString' ? () => original.toString() : Reflect.get(original, key)),
  })
  originals.set(ours, original)
  return ours
}

/** An empty function, so that Elysia finds nothing to prepare for it */
const mark = () => {}

const asList = (hooks: unknown): AnyHook[] =>
  hooks ? (Array.isArray(hooks) ? (hooks as AnyHook[]) : [hooks as AnyHook]) : []

export function traceHooks(app: App) {
  const labelOf = hookLabels(app)

  function traceHook(kind: string, hook: AnyHook): AnyHook {
    const written = typeof hook === 'function' ? { fn: hook } : hook
    if (typeof written === 'string' || typeof written.fn === 'string' || originals.has(written.fn))
      return hook
    const original = written as Hook
    const adds = SUB_KINDS[original.subType ?? kind]
    const { layer, native, notableMs, ...effects } = adds ?? KINDS[kind]!
    let label: HookLabel | undefined
    let step: StepOptions | undefined
    const nameOf = ({ name, adds, module }: HookLabel) =>
      name ?? (adds ? `${native} ${adds}` : module ? `${module} ${native}` : native)
    const stepOf = (known: HookLabel): StepOptions => ({
      name: nameOf(known),
      layer: known.name ? layerOf(known.name, layer) : layer,
      native,
      notableMs,
      attributes: known.module ? { [FW.module]: known.module } : undefined,
    })
    const fn = surround(original.fn, (run, context) => {
      const request = currentRequest()
      if (!request) return run()
      if (kind === 'error') safely(() => request.failed(context.error))
      // Plugins and macros are complete only once the app runs
      label ??= labelOf(original)
      const known = label
      // The first run shows what a `derive` without a name is for
      const learn = (value: unknown, current: Step) => {
        if (isStatus(value)) return
        known.adds = addedKeys(value)
        step = stepOf(known)
        current.describe(step)
      }
      const returned = adds && !known.name && known.adds === undefined ? learn : undefined
      step ??= stepOf(known)
      return request.call({ ...effects, step, returned }, run, context)
    })
    return { ...original, fn }
  }

  const trace = (hooks: Hooks) => {
    for (const kind of [...Object.keys(KINDS), ...Object.keys(SUB_KINDS)]) {
      if (hooks[kind]) hooks[kind] = asList(hooks[kind]).map((hook) => traceHook(kind, hook))
    }
  }
  /** Elysia checks the schemas after the last `transform`, so one of ours tells when that starts */
  const traceCheck = (hooks: Hooks, routeOf: () => Route | undefined) => {
    const isOurs = (hook: AnyHook) =>
      typeof hook === 'object' && originals.get(hook.fn as AnyFunction) === mark
    const beforeCheck = surround(mark, (_, context) => {
      safely(() => currentRequest()?.check(routeOf()!, context))
    })
    hooks.transform = [...asList(hooks.transform).filter((hook) => !isOurs(hook)), { fn: beforeCheck }]
  }
  return { trace, traceCheck }
}
