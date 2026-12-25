import type { ServerResponse } from 'node:http'
import type { AbstractHttpAdapter } from '@nestjs/core'
import {
  layerOf,
  type Next,
  NOTABLE_MS,
  replaceMethods,
  setRoute,
  startStep,
  traceMiddleware,
} from '@vitthas/sdk'
import { NATIVE } from '@vitthas/semantics'
import { wrapMethod } from './methods'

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

/** Middleware added with `app.use()` and every route pass through this adapter, whether Express or Fastify is underneath */
export function traceHttpAdapter(adapter: AbstractHttpAdapter) {
  replaceMethods(adapter, (method, register) => {
    if (method === 'use') {
      return wrapMethod(register, (call, args) =>
        call(args.map((arg) => (isMiddleware(arg) ? traceMiddlewareFunction(arg, arg.name) : arg))),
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
