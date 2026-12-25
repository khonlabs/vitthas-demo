import crypto from 'node:crypto'
import { EventEmitter } from 'node:events'
import fs, { promises } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Injector } from '@nestjs/core/injector/injector.js'
import type { InstanceWrapper } from '@nestjs/core/injector/instance-wrapper.js'
import {
  type AnyFunction,
  NOTABLE_MS,
  replaceMethods,
  safely,
  startStep,
  traceCall,
  wrapFunction,
} from '@vitthas/sdk'
import { FW, NATIVE } from '@vitthas/semantics'
import { isArrowMiddleware, traceArrowMiddleware } from './middleware'
import { classNameOf, nameOf, nameOfValue, tokenName } from './names'
import { endWithResult } from './observable'
import { linkQueue } from './queues'
import { isClass, isNative, isPassedAround, isWrittenIn } from './source'

const { nestjs: native } = NATIVE

/** Libraries keep the options they were given and may compare the functions in them */
const OPTIONS = /options|config/i

/** `ClientProxy` and `ClientGrpc` of NestJS, which are traced where they send */
const isMessageClient = (value: object) => 'dispatchEvent' in value

/** An app can provide these to replace them in its tests, but every library in the process uses the same object */
const SHARED: unknown[] = [globalThis, fs, promises, os, path, crypto]

/** Undefined for an object that is not from a class, such as `{ send: async () => {} }` */
const classOf = ({ constructor: type }: object) =>
  typeof type === 'function' && type !== Object ? (type as AnyFunction) : undefined

/**
 * What a factory made or what the app passed as a value. Connections to a database, a queue or a broker are left out,
 * because their driver is traced and would show the same work twice. So are objects of the language itself, such as a Map.
 */
function isService(value: unknown, token: unknown): value is object {
  if (typeof value !== 'object' || value === null) return false
  if (value instanceof EventEmitter || isMessageClient(value) || SHARED.includes(value)) return false
  const type = classOf(value)
  return !OPTIONS.test(tokenName(token)) && !(type && isNative(type))
}

const traceMethod = (method: AnyFunction, name: string, module: string) =>
  wrapFunction(method, (call) =>
    traceCall(
      startStep({
        name,
        layer: 'provider',
        native: native.provider,
        attributes: { [FW.module]: module },
        notableMs: NOTABLE_MS,
      }),
      call,
      endWithResult,
    ),
  )

const moduleOf = ({ host }: InstanceWrapper) => (host ? classNameOf(host.metatype) : '')

/**
 * Whether replacing this method of an object that already exists goes unnoticed. `then` would make the object look like a Promise.
 * A function that the object keeps, such as a callback or a class, is data unless its class wrote it as `find = async () => {}`.
 */
function isReplaceable(object: object, name: string, method: AnyFunction) {
  if (name === 'then' || isNative(method) || isClass(method)) return false
  const type = classOf(object)
  if (!type) return true
  if (isPassedAround(type, name)) return false
  return !Object.hasOwn(object, name) || (!Object.hasOwn(method, 'prototype') && isWrittenIn(type, method))
}

/** A provider from `useFactory` or `useValue` */
export function traceValue(wrapper: InstanceWrapper, value: unknown = wrapper.instance) {
  if (!isService(value, wrapper.token)) return
  const name = nameOfValue(value, wrapper.token)
  replaceMethods(value, (method, original) =>
    isReplaceable(value, method, original)
      ? traceMethod(original, `${name}.${method}`, moduleOf(wrapper))
      : undefined,
  )
}

/** Most instances have none, and those of a request are created again every time, so this has to be quick */
const hasOwnFunctions = (instance: object) =>
  Object.values(Object.getOwnPropertyDescriptors(instance)).some(({ value }) => typeof value === 'function')

/** Arrow functions are created with every instance. Methods are already traced on the prototype. */
function traceArrowFunctions(instance: object, wrapper: InstanceWrapper) {
  const name = nameOf(instance)
  replaceMethods(instance, (method, original) =>
    Object.hasOwn(instance, method) && isReplaceable(instance, method, original)
      ? traceMethod(original, `${name}.${method}`, moduleOf(wrapper))
      : undefined,
  )
}

/** NestJS's own modules, whose factories return parts of the framework */
const isInternal = ({ host }: InstanceWrapper) => host?.metatype.name === 'InternalCoreModule'

function traceInstance(instance: unknown, wrapper: InstanceWrapper) {
  if (typeof instance !== 'object' || instance === null) return
  const { host, inject, metatype, token, subtype, isAlias } = wrapper
  if (isArrowMiddleware(metatype)) return traceArrowMiddleware(instance)
  if (subtype || isAlias || isInternal(wrapper) || host?.providers.get(token) !== wrapper) return
  if (inject) {
    linkQueue(instance)
    traceValue(wrapper, instance)
  } else if (hasOwnFunctions(instance)) traceArrowFunctions(instance, wrapper)
}

/** Every provider and middleware is created here, including those created again for each request */
export function traceInstances() {
  replaceMethods(Injector.prototype, (name, original) => {
    if (name === 'instantiateClass')
      return wrapFunction(original, async (call, [, wrapper]) => {
        const instance = await call()
        safely(() => traceInstance(instance, wrapper))
        return instance
      })
    if (name !== 'loadPerContext') return undefined
    // Creating the providers of a request can take long, for example when a factory reads the tenant from the database
    return wrapFunction(original, (call, [instance]) =>
      traceCall(
        startStep({
          name: `new ${nameOf(instance)}`,
          layer: 'provider',
          native: 'request scope',
          notableMs: NOTABLE_MS,
        }),
        call,
      ),
    )
  })
}
