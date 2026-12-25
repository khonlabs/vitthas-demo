import type { ArgumentMetadata, CanActivate, NestInterceptor, PipeTransform, Type } from '@nestjs/common'
import { MiddlewareBuilder } from '@nestjs/core'
import { GuardsConsumer } from '@nestjs/core/guards/guards-consumer.js'
import { InterceptorsConsumer } from '@nestjs/core/interceptors/interceptors-consumer.js'
import { PipesConsumer } from '@nestjs/core/pipes/pipes-consumer.js'
import { type AnyFunction, replaceMethods, startStep, traceCall, wrapFunction } from '@vitthas/sdk'
import { NATIVE } from '@vitthas/semantics'
import { traceMiddlewareFunction } from './middleware'
import { endWithResult, endWithStream } from './observable'

const { nestjs: native } = NATIVE

const nameOf = (enhancer: object) => enhancer.constructor.name

const traceGuard = (guard: CanActivate): CanActivate => ({
  canActivate: (context) =>
    traceCall(
      startStep({ name: nameOf(guard), layer: 'guard', native: native.guard }),
      () => guard.canActivate(context),
      endWithResult,
    ),
})

/** `ParseIntPipe param id` บอกว่าข้อมูลส่วนไหนไม่ผ่าน เพราะ pipe ตัวเดียวใช้ตรวจหลายส่วน */
const describePipe = (pipe: PipeTransform, { type, data }: ArgumentMetadata) =>
  [nameOf(pipe), type, data].filter((part) => typeof part === 'string' && part).join(' ')

const tracePipe = (pipe: PipeTransform): PipeTransform => ({
  transform: (value, metadata) =>
    traceCall(startStep({ name: describePipe(pipe, metadata), layer: 'pipe', native: native.pipe }), () =>
      pipe.transform(value, metadata),
    ),
})

/** interceptor ครอบทุกอย่างที่ตามมา ขั้นตอนเหล่านั้นจึงอยู่ข้างใน */
const traceInterceptor = (interceptor: NestInterceptor): NestInterceptor => ({
  intercept: (context, next) =>
    traceCall(
      startStep({ name: nameOf(interceptor), layer: 'middleware', native: native.interceptor }),
      () => interceptor.intercept(context, next),
      endWithStream,
    ),
})

/** middleware แบบฟังก์ชันถูก NestJS ห่อเป็น class ที่ไม่มีชื่อ จึงต้องครอบก่อนถึงตอนนั้น */
function traceConsumerMiddleware(middleware: AnyFunction | Type) {
  const { prototype } = middleware
  if (typeof prototype?.use !== 'function')
    return traceMiddlewareFunction(middleware as AnyFunction, middleware.name)
  replaceMethods(prototype, (name, use) =>
    name === 'use' ? traceMiddlewareFunction(use, middleware.name) : undefined,
  )
  return middleware
}

/** แทน argument ของ method ก่อนเรียกตัวจริง */
const replaceArguments = (target: object, method: string, replace: (args: unknown[]) => unknown[]) =>
  replaceMethods(target, (name, original) =>
    name === method ? wrapFunction(original, (call, args) => call(replace(args))) : undefined,
  )

/**
 * ทุก guard, pipe และ interceptor ถูกเรียกผ่านสาม class นี้ ไม่ว่าจะใส่ไว้ทั้งแอป ที่ controller หรือที่ method
 * จึงไม่ต้องรู้ว่าแอปใส่ไว้ตรงไหน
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
