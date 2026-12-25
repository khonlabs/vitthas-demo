import { NATIVE } from '@vitthas/semantics'
import type { App, Route, Schemas } from './app'

const INPUTS = ['body', 'headers', 'params', 'query', 'cookie']

/** A schema can be on the route itself, or come from any number of guards and macros */
const schemasOf = ({ hooks }: Route, part: string) =>
  [hooks as Schemas, ...(hooks.standaloneValidator ?? [])].map((schemas) => schemas[part]).filter(Boolean)

type StandardSchema = { '~standard'?: { vendor?: string } }

/** Elysia accepts its own `t` and any library that follows Standard Schema, such as Zod */
function libraryOf(schema: unknown) {
  const vendor = (schema as StandardSchema)['~standard']?.vendor
  return vendor ? `${vendor} schema` : NATIVE.elysia.pipe
}

function describeCheck(route: Route, parts: string[]) {
  const checked = parts.filter((part) => schemasOf(route, part).length > 0)
  if (checked.length === 0) return undefined
  return { name: `validate ${checked.join(', ')}`, native: libraryOf(schemasOf(route, checked[0]!)[0]) }
}

type Checks = {
  /** What Elysia checks before the guards */
  input: ReturnType<typeof describeCheck>
  /** What Elysia checks after the handler */
  answer: ReturnType<typeof describeCheck>
}

const known = new WeakMap<Route, Checks>()

export function checksOf(route: Route): Checks {
  let checks = known.get(route)
  if (!checks) {
    checks = { input: describeCheck(route, INPUTS), answer: describeCheck(route, ['response']) }
    known.set(route, checks)
  }
  return checks
}

/**
 * A route with a constant answer has no function that could tell its path, and Elysia can fail before it calls one,
 * such as at a cookie with a wrong signature. So this asks the router in the same way as Elysia does.
 */
export function findRoute({ router, config }: App, { method, url }: Request): Route | undefined {
  const path = URL.parse(url)?.pathname
  if (!path) return undefined
  const { history } = router
  const fixed = router.static[path]
  const index = fixed?.[method] ?? fixed?.ALL
  if (index !== undefined) return history[index]
  const tree = config.aot === false ? router.dynamic : router.http
  const store = (as: string, at: string) => tree.find(as, at)?.store
  const found = store(method, path) ?? store('ALL', path)
  // The router keeps its own object for a route. Looking up a pattern as if it was a path finds the same one.
  return found && history.find((route) => store(route.method, route.path) === found)
}
