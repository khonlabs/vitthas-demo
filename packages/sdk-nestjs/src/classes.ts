import type { Type } from '@nestjs/common'
import { ModuleRef, type ModulesContainer, Reflector } from '@nestjs/core'
import { type AnyFunction, NOTABLE_MS, replaceMethods, startJob, startStep, traceCall } from '@vitthas/sdk'
import { NATIVE } from '@vitthas/semantics'
import { wrapMethod } from './methods'
import { endWithResult } from './observable'

const { nestjs: native } = NATIVE

/** Keys that NestJS decorators use to store metadata. Not every app installs these packages, so they cannot be imported. */
const METADATA = {
  route: 'path',
  schedule: 'SCHEDULER_TYPE',
  message: 'microservices:pattern',
  queue: 'bullmq:processor_metadata',
}
const SCHEDULES: Record<number, string> = { 1: '@Cron', 2: '@Timeout', 3: '@Interval' }

const traceHandler = (method: AnyFunction, name: string) =>
  wrapMethod(method, (call) =>
    traceCall(startStep({ name, layer: 'handler', native: native.handler }), call, endWithResult),
  )

const traceProvider = (method: AnyFunction, name: string) =>
  wrapMethod(method, (call) =>
    traceCall(
      startStep({ name, layer: 'provider', native: native.provider, notableMs: NOTABLE_MS }),
      call,
      endWithResult,
    ),
  )

/** The same method can also be called inside a request, where it is a plain provider */
const traceBackground = (method: AnyFunction, name: string, kind: string) =>
  wrapMethod(method, (call) =>
    traceCall(
      startStep({ name, layer: 'provider', native: kind }) ?? startJob({ name, native: kind }),
      call,
      endWithResult,
    ),
  )

function backgroundKind(type: Type, name: string, method: AnyFunction) {
  const schedule = Reflect.getMetadata(METADATA.schedule, method)
  if (schedule !== undefined) return SCHEDULES[schedule] ?? 'schedule'
  if (Reflect.hasMetadata(METADATA.message, method)) return '@MessagePattern'
  return name === 'process' && Reflect.hasMetadata(METADATA.queue, type) ? '@Processor' : undefined
}

function traceClass(type: Type, trace: (method: AnyFunction, name: string) => AnyFunction | undefined) {
  replaceMethods(type.prototype, (method, original) => {
    const name = `${type.name}.${method}`
    const kind = backgroundKind(type, method, original)
    return kind ? traceBackground(original, name, kind) : trace(original, name)
  })
}

/** NestJS classes that every module has */
const BUILT_IN: unknown[] = [ModuleRef, Reflector]

/** Wraps the classes of every module before NestJS binds the routes, so it works for every scope without changing the app */
export function traceModules(container: ModulesContainer) {
  const modules = [...container.values()]
  // Guards, pipes, interceptors and filters are already recorded as their own steps
  const enhancers = new Set(
    modules.flatMap(({ injectables }) => [...injectables.values()].map((i) => i.metatype)),
  )
  for (const module of modules) {
    for (const { metatype } of module.controllers.values()) {
      traceClass(metatype as Type, (method, name) =>
        Reflect.hasMetadata(METADATA.route, method) ? traceHandler(method, name) : undefined,
      )
    }
    for (const { metatype, inject, subtype } of module.providers.values()) {
      // Only factories have `inject`, and constants have no class
      if (!metatype || inject || subtype || metatype === module.metatype) continue
      if (BUILT_IN.includes(metatype) || enhancers.has(metatype)) continue
      traceClass(metatype as Type, traceProvider)
    }
  }
}
