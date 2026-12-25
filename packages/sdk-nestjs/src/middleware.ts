import type { ServerResponse } from 'node:http'
import type { Type } from '@nestjs/common'
import type { AbstractHttpAdapter } from '@nestjs/core'
import { isMiddlewareClass } from '@nestjs/core/middleware/utils.js'
import {
  type AnyFunction,
  layerOf,
  type Next,
  NOTABLE_MS,
  replaceMethods,
  setRoute,
  startStep,
  traceCall,
  traceMiddleware,
} from '@vitthas/sdk'
import { NATIVE } from '@vitthas/semantics'
import { wrapMethod } from './methods'
import { classNameOf, nameOf } from './names'

/** The body parsers that NestJS adds itself, which run on every request even without a body */
const PARSERS = ['jsonParser', 'urlencodedParser']

type Middleware = (request: unknown, response: ServerResponse, next: Next) => unknown

export const traceMiddlewareFunction = (middleware: Middleware, name: string) =>
  wrapMethod(middleware, (call, [request, response, next]) => {
    const step = startStep({
      name: name || 'anonymous middleware',
      layer: layerOf(name, 'middleware'),
      native: NATIVE.nestjs.middleware,
      notableMs: name && !PARSERS.includes(name) ? undefined : NOTABLE_MS,
    })
    return traceMiddleware(step, response, next, (leave) => call([request, response, leave]))
  })

/** Classes whose `use = (req, res, next) => {}` is made with every instance, such as the one of nestjs-cls */
const arrowClasses = new WeakSet<object>()

/** NestJS wraps function middleware in a class without a name, so it has to be wrapped before that */
export function traceConsumerMiddleware(middleware: AnyFunction | Type) {
  if (!isMiddlewareClass(middleware))
    return traceMiddlewareFunction(middleware as AnyFunction, middleware.name)
  if (!('use' in middleware.prototype)) arrowClasses.add(middleware)
  replaceMethods(middleware.prototype, (name, use) =>
    name === 'use' ? traceMiddlewareFunction(use, classNameOf(middleware)) : undefined,
  )
  return middleware
}

export const isArrowMiddleware = (type: unknown) => typeof type === 'function' && arrowClasses.has(type)

export const traceArrowMiddleware = (instance: object) =>
  replaceMethods(instance, (name, use) =>
    name === 'use' ? traceMiddlewareFunction(use, nameOf(instance)) : undefined,
  )

const isMiddleware = (value: unknown): value is Middleware =>
  // Error handlers take 4 arguments and run after something has already failed
  typeof value === 'function' && value.length <= 3

const ROUTE_METHODS = new Set([
  'get',
  'post',
  'put',
  'patch',
  'delete',
  'options',
  'head',
  'search',
  'query',
  'all',
])

/** Turning a large object into JSON blocks every other request too, so it has its own step when it takes long */
const ANSWERS: Record<string, string> = { reply: 'write response', render: 'render view' }

/** Middleware added with `app.use()` and every route pass through this adapter, whether Express or Fastify is underneath */
export function traceHttpAdapter(adapter: AbstractHttpAdapter) {
  replaceMethods(adapter, (method, register) => {
    if (method === 'use') {
      return wrapMethod(register, (call, args) =>
        call(args.map((arg) => (isMiddleware(arg) ? traceMiddlewareFunction(arg, arg.name) : arg))),
      )
    }
    const answer = ANSWERS[method]
    if (answer) {
      return wrapMethod(register, (call) =>
        traceCall(
          startStep({
            name: answer,
            layer: 'request',
            native: `HTTP adapter ${method}`,
            notableMs: NOTABLE_MS,
          }),
          call,
        ),
      )
    }
    if (!ROUTE_METHODS.has(method)) return undefined
    return wrapMethod(register, (call, args) => {
      const [path, handler] = args
      if (args.length !== 2 || typeof path !== 'string' || typeof handler !== 'function') return call()
      return call([
        path,
        wrapMethod(handler, (handle) => {
          setRoute(path)
          return handle()
        }),
      ])
    })
  })
}
