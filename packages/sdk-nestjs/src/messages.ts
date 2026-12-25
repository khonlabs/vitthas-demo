import { ExternalExceptionsHandler } from '@nestjs/core/exceptions/external-exceptions-handler.js'
import { ExternalContextCreator } from '@nestjs/core/helpers/external-context-creator.js'
import { SpanKind } from '@opentelemetry/api'
import {
  type AnyFunction,
  type Around,
  type Carrier,
  failEntry,
  originalOf,
  receiveContext,
  replaceMethods,
  startJob,
  startStep,
  traceCall,
  wrapFunction,
} from '@vitthas/sdk'
import { traceResolver } from './graphql'
import { messageKind, METADATA } from './metadata'
import { nameOf, nameOfPattern } from './names'
import { endWithReply, endWithResult } from './observable'
import { loadOptional } from './optional'

type Class = { prototype: object }
type Filter = { exceptionMetatypes: (abstract new (...args: never[]) => unknown)[] }

/** NestJS builds one function per handler that runs its guards, interceptors, pipes and filters. `wrap` replaces that function. */
const wrapCreated = (
  creator: Class,
  wrap: (run: AnyFunction, args: unknown[]) => AnyFunction,
  prepare = (args: unknown[]) => args,
) =>
  replaceMethods(creator.prototype, (name, create) =>
    name === 'create' ? wrapFunction(create, (call, args) => wrap(call(prepare(args)), args)) : undefined,
  )

/**
 * Like a request with status 500, work fails when an error reaches the end and nothing in the app expected that kind of error.
 * A filter for certain errors, such as `@Catch(OrderError)`, means that the app did expect them.
 */
const failUnexpected: Around<AnyFunction> = (call, [exception], handler) => {
  const { filters } = handler as { filters: Filter[] }
  const chosen = filters.find(
    ({ exceptionMetatypes: types }) => !types.length || types.some((type) => exception instanceof type),
  )
  if (!chosen?.exceptionMetatypes.length) failEntry(exception)
  return call()
}

const traceExceptions = (handler: Class, method: string) =>
  replaceMethods(handler.prototype, (name, original) =>
    name === method ? wrapFunction(original, failUnexpected) : undefined,
  )

/** What NestJS calls the transport in the class of its context, and what OpenTelemetry calls it */
const SYSTEMS: Record<string, string> = {
  KafkaContext: 'kafka',
  MqttContext: 'mqtt',
  NatsContext: 'nats',
  RedisContext: 'redis',
  RmqContext: 'rabbitmq',
}

type MessageContext = { getMetadata?: () => Carrier; getMap?: () => Carrier }

/** Only gRPC passes its own metadata here instead of a context, and older versions of NestJS have none */
const metadataOf = (context: MessageContext | undefined) => context?.getMetadata?.() ?? context?.getMap?.()

function traceMicroservices() {
  const contexts = loadOptional<{ RpcContextCreator: Class }>(
    '@nestjs/microservices/context/rpc-context-creator.js',
  )
  const exceptions = loadOptional<{ RpcExceptionsHandler: Class }>(
    '@nestjs/microservices/exceptions/rpc-exceptions-handler.js',
  )
  if (!contexts || !exceptions) return
  traceExceptions(exceptions.RpcExceptionsHandler, 'handle')
  wrapCreated(contexts.RpcContextCreator, (run, [, handler]) => {
    const name = nameOfPattern(Reflect.getMetadata(METADATA.message, handler as object))
    const native = messageKind(handler as AnyFunction)
    const kind = native === '@MessagePattern' ? SpanKind.SERVER : SpanKind.CONSUMER
    return wrapFunction(run, (call, [, context]) => {
      const system = context && SYSTEMS[nameOf(context)]
      const attributes = system && { 'messaging.system': system, 'messaging.destination.name': name }
      const parent = receiveContext(metadataOf(context))
      return traceCall(startJob({ name, native, kind, attributes, parent }), call, endWithReply)
    })
  })
}

function traceGateways() {
  const contexts = loadOptional<{ WsContextCreator: Class }>(
    '@nestjs/websockets/context/ws-context-creator.js',
  )
  const exceptions = loadOptional<{ WsExceptionsHandler: Class }>(
    '@nestjs/websockets/exceptions/ws-exceptions-handler.js',
  )
  if (!contexts || !exceptions) return
  traceExceptions(exceptions.WsExceptionsHandler, 'handle')
  wrapCreated(contexts.WsContextCreator, (run, [gateway, handler]) => {
    const { namespace } = Reflect.getMetadata(METADATA.gatewayOptions, (gateway as object).constructor) ?? {}
    const event = nameOfPattern(Reflect.getMetadata(METADATA.gatewayMessage, handler as object))
    const name = ['WS', namespace, event].filter(Boolean).join(' ')
    return wrapFunction(run, (call) =>
      traceCall(startJob({ name, native: '@SubscribeMessage' }), call, endWithReply),
    )
  })
}

/** The step made around the guards has the name of the handler, so the handler does not need a second one */
const withoutHandlerStep = ([instance, handler, ...rest]: unknown[]) => [
  instance,
  originalOf(handler as AnyFunction),
  ...rest,
]

/** The arguments of `ExternalContextCreator.create` */
type ExternalHandler = [
  instance: object,
  handler: AnyFunction,
  method: string,
  metadataKey: unknown,
  paramsFactory: unknown,
  contextId: unknown,
  inquirerId: unknown,
  options?: { filters?: boolean },
  type?: string,
]

/** GraphQL and packages outside NestJS, such as those for RabbitMQ or Telegram, run their handlers through this class */
function traceExternalHandlers() {
  traceExceptions(ExternalExceptionsHandler, 'next')
  const trace = (run: AnyFunction, args: unknown[]) => {
    const [instance, handler, method, , , , , options, type = 'external'] = args as ExternalHandler
    const name = `${nameOf(instance)}.${method}`
    if (type === 'graphql') {
      return traceResolver({ run, handler, name, hasFilters: options?.filters ?? true })
    }
    const native = `${type} handler`
    return wrapFunction(run, (call) =>
      traceCall(
        startStep({ name, layer: 'handler', native }) ?? startJob({ name, native }),
        call,
        endWithResult,
      ),
    )
  }
  wrapCreated(ExternalContextCreator, trace, withoutHandlerStep)
}

/** Work that does not come from an HTTP route. Every message gets a trace that starts before its guards run. */
export function traceMessages() {
  traceExternalHandlers()
  traceMicroservices()
  traceGateways()
}
