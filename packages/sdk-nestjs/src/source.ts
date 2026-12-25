import { type AnyFunction, originalOf } from '@vitthas/sdk'

const sourceOf = (fn: AnyFunction) => Function.prototype.toString.call(originalOf(fn))

const natives = new WeakMap<AnyFunction, boolean>()

/** Functions and classes of the language itself, and functions from `bind()` */
export function isNative(fn: AnyFunction) {
  let native = natives.get(fn)
  if (native === undefined) {
    native = /\{\s*\[native code\]\s*\}\s*$/.test(sourceOf(fn))
    natives.set(fn, native)
  }
  return native
}

/** A class that an object keeps, such as the entity of a TypeORM repository. Compiled to an old target it is a function with a capital letter. */
export const isClass = (fn: AnyFunction) =>
  Object.hasOwn(fn, 'prototype') && (/^class\b/.test(sourceOf(fn)) || /^[A-Z]/.test(fn.name))

type ClassSource = { text: string; passedAround: Set<string> }

const sources = new WeakMap<AnyFunction, ClassSource>()

/** `this.send` in the source of a class where it is neither called nor set */
const USED_AS_VALUE = /\bthis\.([\w$]+)(?![\w$]|\s*(?:\?\.\s*)?\(|\s*=[^=])/g

/** Everything written in a class and its parents. In code compiled to an old target, methods are outside the constructor. */
function classText(type: AnyFunction): string {
  const own = sourceOf(type)
  const methods = own.startsWith('class')
    ? []
    : Object.values(Object.getOwnPropertyDescriptors(type.prototype ?? {}))
        .map(({ value }) => value)
        .filter((value) => typeof value === 'function' && value !== type)
        .map(sourceOf)
  const parent = Object.getPrototypeOf(type)
  return [own, ...methods, parent === Function.prototype || !parent ? '' : classText(parent)].join('\n')
}

function classSource(type: AnyFunction) {
  let source = sources.get(type)
  if (!source) {
    const text = classText(type)
    source = { text, passedAround: new Set([...text.matchAll(USED_AS_VALUE)].map(([, name]) => name!)) }
    sources.set(type, source)
  }
  return source
}

/** A function that the class writes itself, and not one that it was given or got from a library */
export const isWrittenIn = (type: AnyFunction, fn: AnyFunction) =>
  classSource(type).text.includes(sourceOf(fn))

/**
 * Whether the class uses this method as a value, as in `emitter.on('paid', this.send)`, and not only calls it.
 * It may have done so before the method was replaced, and `emitter.off('paid', this.send)` needs the same function again.
 */
export const isPassedAround = (type: AnyFunction, method: string) =>
  classSource(type).passedAround.has(method)
