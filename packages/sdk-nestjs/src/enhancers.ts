import type { ArgumentMetadata, CanActivate, NestInterceptor, PipeTransform, Type } from '@nestjs/common'
import { MiddlewareBuilder } from '@nestjs/core'
import { GuardsConsumer } from '@nestjs/core/guards/guards-consumer.js'
import { InterceptorsConsumer } from '@nestjs/core/interceptors/interceptors-consumer.js'
import { isMiddlewareClass } from '@nestjs/core/middleware/utils.js'
import { PipesConsumer } from '@nestjs/core/pipes/pipes-consumer.js'
import { type AnyFunction, replaceMethods, startStep, traceCall, wrapFunction } from '@vitthas/sdk'
import { NATIVE } from '@vitthas/semantics'
import { traceMiddlewareFunction } from './middleware'
import { endWithResult, endWithStream } from './observable'

const { nestjs: native } = NATIVE

/** Any object with the right method works as a guard or a pipe, even one without a class */
const nameOf = ({ constructor: type }: object) => (typeof type === 'function' ? type.name : 'Object')

const traceGuard = (guard: CanActivate): CanActivate => ({
  canActivate: (context) =>
    traceCall(
      startStep({ name: nameOf(guard), layer: 'guard', native: native.guard }),
      () => guard.canActivate(context),
      endWithResult,
    ),
})

/** `ParseIntPipe param id` says which part of the input failed, because one pipe checks several parts */
const describePipe = (pipe: PipeTransform, { type, data }: ArgumentMetadata) =>
  [nameOf(pipe), type, data].filter((part) => typeof part === 'string' && part).join(' ')

const tracePipe = (pipe: PipeTransform): PipeTransform => ({
  transform: (value, metadata) =>
    traceCall(startStep({ name: describePipe(pipe, metadata), layer: 'pipe', native: native.pipe }), () =>
      pipe.transform(value, metadata),
    ),
})

/** An interceptor wraps everything after it, so those steps are inside it */
const traceInterceptor = (interceptor: NestInterceptor): NestInterceptor => ({
  intercept: (context, next) =>
    traceCall(
      startStep({ name: nameOf(interceptor), layer: 'middleware', native: native.interceptor }),
      () => interceptor.intercept(context, next),
      endWithStream,
    ),
})

/** NestJS wraps function middleware in a class without a name, so it has to be wrapped before that */
function traceConsumerMiddleware(middleware: AnyFunction | Type) {
  if (!isMiddlewareClass(middleware))
    return traceMiddlewareFunction(middleware as AnyFunction, middleware.name)
  // `use = (req, res, next) => {}` is made with every instance, so it is not here yet and is not measured
  replaceMethods(middleware.prototype, (name, use) =>
    name === 'use' ? traceMiddlewareFunction(use, middleware.name) : undefined,
  )
  return middleware
}

/** Replaces the arguments of a method before calling the original */
const replaceArguments = (target: object, method: string, replace: (args: unknown[]) => unknown[]) =>
  replaceMethods(target, (name, original) =>
    name === method ? wrapFunction(original, (call, args) => call(replace(args))) : undefined,
  )

/**
 * Every guard, pipe and interceptor is called through these three classes, whether it is set on the app, a controller or a method,
 * so we do not need to know where the app put it.
 */
export function traceEnhancers() {
  replaceArguments(GuardsConsumer.prototype, 'tryActivate', ([guards, ...rest]) => [
    (guards as CanActivate[]).map(traceGuard),
    ...rest,
  ])
  replaceArguments(PipesConsumer.prototype, 'applyPipes', ([value, metadata, pipes]) => [
    value,
    metadata,
    (pipes as PipeTransform[]).map(tracePipe),
  ])
  replaceArguments(InterceptorsConsumer.prototype, 'intercept', ([interceptors, ...rest]) => [
    (interceptors as NestInterceptor[]).map(traceInterceptor),
    ...rest,
  ])
  replaceArguments(MiddlewareBuilder.prototype, 'apply', (middleware) =>
    middleware
      .flat()
      .map((item) => (typeof item === 'function' ? traceConsumerMiddleware(item as Type) : item)),
  )
}
