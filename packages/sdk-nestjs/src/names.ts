import type { Type } from '@nestjs/common'

const CLASS_NAME = /^class ([\w$]+)/

/**
 * `mixin()` gives a class a random name, new every time the app starts, so `AuthGuard('jwt')` would never have the same name twice.
 * The source of the class still has the name it was written with.
 */
export function classNameOf(type: Type) {
  const written = CLASS_NAME.exec(Function.prototype.toString.call(type))?.[1]
  if (written?.startsWith('Mixin')) return written.slice('Mixin'.length)
  // A class can have a static method called `name`
  return typeof type.name === 'string' ? type.name : (written ?? 'class')
}

/** A guard or a pipe can be any object with the right method, even one without a class */
export function nameOf(instance: object) {
  const type: unknown = instance.constructor
  return typeof type === 'function' ? classNameOf(type as Type) : 'Object'
}

/** What a module provides something as: a class, a string or a symbol */
export const tokenName = (token: unknown) => {
  if (typeof token === 'function') return token.name
  return typeof token === 'symbol' ? (token.description ?? '') : String(token)
}

/** A factory or a value has two names, and the more specific one says more: `OrderRepository` over `Repository`, `StripeClient` over `STRIPE` */
export function nameOfValue(value: object, token: unknown) {
  const type = value.constructor?.name
  const provided = tokenName(token)
  return !type || type === 'Object' || provided.endsWith(type) ? provided : type
}

type GrpcMethod = { service?: string; rpc?: string }

const describePattern = (pattern: unknown) => {
  if (typeof pattern !== 'object' || pattern === null) return String(pattern)
  const { service, rpc } = pattern as GrpcMethod
  return service && rpc ? `${service}/${rpc}` : JSON.stringify(pattern)
}

/** The pattern as the app declared it. The subject of a message that matched `orders.*` would make every message its own route. */
export const nameOfPattern = (patterns: unknown) => [patterns].flat().map(describePattern).join(', ')
