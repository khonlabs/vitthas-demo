import type {
  ArgumentMetadata,
  ArgumentsHost,
  CanActivate,
  ExceptionFilter,
  NestInterceptor,
  PipeTransform,
  Type,
} from '@nestjs/common'
import { MiddlewareBuilder } from '@nestjs/core'
import { BaseExceptionFilterContext } from '@nestjs/core/exceptions/base-exception-filter-context.js'
import { GuardsConsumer } from '@nestjs/core/guards/guards-consumer.js'
import { ContextUtils } from '@nestjs/core/helpers/context-utils.js'
import { InterceptorsConsumer } from '@nestjs/core/interceptors/interceptors-consumer.js'
import { PipesConsumer } from '@nestjs/core/pipes/pipes-consumer.js'
import {
  type AnyFunction,
  NOTABLE_MS,
  replaceMethods,
  startStep,
  traceCall,
  wrapFunction,
} from '@vitthas/sdk'
import { NATIVE } from '@vitthas/semantics'
import { traceConsumerMiddleware } from './middleware'
import { nameOf } from './names'
import { endWithReply, endWithResult, endWithStream } from './observable'
import { validate } from './validation'

const { nestjs: native } = NATIVE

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
      validate(pipe, value, metadata),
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

/**
 * NestJS reads the types in `@Catch()` from the prototype, so the traced filter has the real one as its prototype.
 * A filter may answer with an Observable that fails, which is not a failure of the filter.
 */
const traceFilter = (filter: ExceptionFilter) =>
  Object.create(filter, {
    catch: {
      value: (exception: unknown, host: ArgumentsHost) =>
        traceCall(
          startStep({ name: nameOf(filter), layer: 'middleware', native: 'exception filter' }),
          // eslint-disable-next-line promise/valid-params -- the method of a filter, not of a Promise
          () => filter.catch(exception, host),
          endWithReply,
        ),
    },
  })

/** The function given to `createParamDecorator`, which often reads the user from the session or the database */
const traceParamDecorator = (factory: AnyFunction, data: unknown) =>
  wrapFunction(factory, (call) =>
    traceCall(
      startStep({
        name: [factory.name || 'param decorator', data].filter((part) => typeof part === 'string').join(' '),
        layer: 'pipe',
        native: 'param decorator',
        notableMs: NOTABLE_MS,
      }),
      call,
    ),
  )

/** Replaces the arguments of a method before calling the original */
const replaceArguments = (target: object, method: string, replace: (args: unknown[]) => unknown[]) =>
  replaceMethods(target, (name, original) =>
    name === method ? wrapFunction(original, (call, args) => call(replace(args))) : undefined,
  )

/**
 * Every guard, pipe, interceptor and filter goes through these classes, whether it is set on the app, a controller or a method,
 * so we do not need to know where the app put it. They are the same for HTTP, GraphQL, WebSocket and microservices.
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
  replaceMethods(BaseExceptionFilterContext.prototype, (name, original) =>
    name === 'getFilterInstance'
      ? wrapFunction(original, (call) => {
          const filter = call()
          return typeof filter?.catch === 'function' ? traceFilter(filter) : filter
        })
      : undefined,
  )
  replaceArguments(ContextUtils.prototype, 'getCustomFactory', ([factory, data, ...rest]) => [
    typeof factory === 'function' ? traceParamDecorator(factory as AnyFunction, data) : factory,
    data,
    ...rest,
  ])
  replaceArguments(MiddlewareBuilder.prototype, 'apply', (middleware) =>
    middleware
      .flat()
      .map((item) => (typeof item === 'function' ? traceConsumerMiddleware(item as Type) : item)),
  )
}
