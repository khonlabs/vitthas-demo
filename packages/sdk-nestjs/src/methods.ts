import { type AnyFunction, type Around, wrapFunction } from '@vitthas/sdk'

/** NestJS decorators store metadata on the function itself, so the wrapper needs the same metadata or the route disappears */
export function wrapMethod<F extends AnyFunction>(method: F, around: Around<F>): F {
  const wrapper = wrapFunction(method, around)
  for (const key of Reflect.getMetadataKeys(method)) {
    Reflect.defineMetadata(key, Reflect.getMetadata(key, method), wrapper)
  }
  return wrapper
}
