import type { Type } from '@nestjs/common'
import { ModuleRef, Reflector } from '@nestjs/core'
import { InstanceLoader } from '@nestjs/core/injector/instance-loader.js'
import type { InstanceWrapper } from '@nestjs/core/injector/instance-wrapper.js'
import type { Module } from '@nestjs/core/injector/module.js'
import {
  type AnyFunction,
  NOTABLE_MS,
  replaceMethods,
  safely,
  startJob,
  startStep,
  traceCall,
  wrapFunction,
} from '@vitthas/sdk'
import { FW, NATIVE } from '@vitthas/semantics'
import { traceValue } from './instances'
import { backgroundKind, METADATA } from './metadata'
import { wrapMethod } from './methods'
import { classNameOf } from './names'
import { endWithResult } from './observable'
import { describeQueueJob } from './queues'

const { nestjs: native } = NATIVE

type Method = { name: string; module: string }
type Trace = (method: AnyFunction, described: Method) => AnyFunction | undefined

const traceHandler: Trace = (method, { name, module }) =>
  wrapMethod(method, (call) =>
    traceCall(
      startStep({ name, layer: 'handler', native: native.handler, attributes: { [FW.module]: module } }),
      call,
      endWithResult,
    ),
  )

const traceProvider: Trace = (method, { name, module }) =>
  wrapMethod(method, (call) =>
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

/** NestJS binds these to a gateway or a microservice, which already started the job around them */
const BOUND = ['@MessagePattern', '@EventPattern', '@SubscribeMessage']

/** The same method can also be called inside a request, where it is a step of that request */
const traceBackground = (method: AnyFunction, { name, module }: Method, kind: string) => {
  const layer = BOUND.includes(kind) ? 'handler' : 'provider'
  return wrapMethod(method, (call, [message]) => {
    const attributes = { [FW.module]: module }
    const step =
      startStep({ name, layer, native: kind, attributes }) ??
      startJob({
        name,
        native: kind,
        ...((kind === '@Processor' && safely(() => describeQueueJob(message, attributes))) || { attributes }),
      })
    return traceCall(step, call, endWithResult)
  })
}

function traceClass(type: Type, module: string, trace: Trace) {
  const className = classNameOf(type)
  replaceMethods(type.prototype, (method, original) => {
    const described = { name: `${className}.${method}`, module }
    const kind = backgroundKind(type, method, original)
    return kind ? traceBackground(original, described, kind) : trace(original, described)
  })
}

/** NestJS classes that every module has */
const BUILT_IN: unknown[] = [ModuleRef, Reflector]

/** Only passes an event on to the listener, which has a step of its own. Not every app installs the package, so it goes by name. */
const PASS_THROUGH = 'EventSubscribersLoader'

/** Guards, pipes, interceptors and filters are already recorded as their own steps */
const enhancersOf = (modules: Module[]) =>
  new Set(modules.flatMap(({ injectables }) => [...injectables.values()].map((i) => i.metatype)))

function traceModules(modules: Module[]) {
  const enhancers = enhancersOf(modules)
  const traceProviders = (wrapper: InstanceWrapper, module: Module) => {
    const { metatype, inject, subtype } = wrapper
    if (subtype || metatype === module.metatype) return
    // Constants have no class. Only factories have `inject`, and their result is traced when it is created.
    if (!metatype) return traceValue(wrapper)
    if (inject || BUILT_IN.includes(metatype) || enhancers.has(metatype) || metatype.name === PASS_THROUGH)
      return
    traceClass(metatype as Type, classNameOf(module.metatype), traceProvider)
  }
  const traceController = ({ metatype }: InstanceWrapper, module: Module) =>
    traceClass(metatype as Type, classNameOf(module.metatype), (method, described) =>
      Reflect.hasMetadata(METADATA.route, method) ? traceHandler(method, described) : undefined,
    )
  for (const module of modules) {
    for (const wrapper of module.controllers.values()) safely(() => traceController(wrapper, module))
    for (const wrapper of module.providers.values()) safely(() => traceProviders(wrapper, module))
  }
}

type Modules = Map<string, Module>
type Loader = { container: { getModules(): Modules } }

/**
 * Wraps the classes of modules right before NestJS creates anything from them, so it works for every scope without changing the app.
 * Later is too late: `emitter.on('paid', this.send)` in a constructor would keep a method that `emitter.off` no longer finds.
 */
export function traceClasses() {
  replaceMethods(InstanceLoader.prototype, (name, original) =>
    name === 'createInstancesOfDependencies'
      ? wrapFunction(original, (call, [modules], loader) => {
          const created: Modules = modules ?? (loader as Loader).container.getModules()
          traceModules([...created.values()])
          return call()
        })
      : undefined,
  )
}
