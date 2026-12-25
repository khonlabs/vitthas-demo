import type { Type } from '@nestjs/common'
import type { AnyFunction } from '@vitthas/sdk'

/** Keys that NestJS decorators use to store metadata. Not every app installs these packages, so they cannot be imported. */
export const METADATA = {
  route: 'path',
  schedule: 'SCHEDULER_TYPE',
  eventListener: 'EVENT_LISTENER_METADATA',
  message: 'microservices:pattern',
  messageKind: 'microservices:handler_type',
  gateway: 'websockets:is_gateway',
  gatewayOptions: 'websockets:gateway_options',
  gatewayMessage: 'message',
  resolver: 'graphql:resolver_type',
  bullProcess: 'bull:module_queue_process',
  bullmqProcessor: 'bullmq:processor_metadata',
  commandHandler: '__commandHandler__',
  queryHandler: '__queryHandler__',
  eventsHandler: '__eventsHandler__',
}

const SCHEDULES: Record<number, string> = { 1: '@Cron', 2: '@Timeout', 3: '@Interval' }

/** Decorators of a class that name the one method NestJS calls */
const CLASS_KINDS: { key: string; method: string; native: string }[] = [
  { key: METADATA.bullmqProcessor, method: 'process', native: '@Processor' },
  { key: METADATA.commandHandler, method: 'execute', native: '@CommandHandler' },
  { key: METADATA.queryHandler, method: 'execute', native: '@QueryHandler' },
  { key: METADATA.eventsHandler, method: 'handle', native: '@EventsHandler' },
  { key: METADATA.gateway, method: 'handleConnection', native: 'gateway connection' },
  { key: METADATA.gateway, method: 'handleDisconnect', native: 'gateway connection' },
]

const EVENT_PATTERN = 2

export const messageKind = (method: AnyFunction) =>
  Reflect.getMetadata(METADATA.messageKind, method) === EVENT_PATTERN ? '@EventPattern' : '@MessagePattern'

/** The decorator of a method that NestJS can call outside a request. Undefined for a plain method. */
export function backgroundKind(type: Type, name: string, method: AnyFunction) {
  const schedule = Reflect.getMetadata(METADATA.schedule, method)
  if (schedule !== undefined) return SCHEDULES[schedule] ?? 'schedule'
  if (Reflect.hasMetadata(METADATA.message, method)) return messageKind(method)
  if (Reflect.hasMetadata(METADATA.gatewayMessage, method) && Reflect.hasMetadata(METADATA.gateway, type))
    return '@SubscribeMessage'
  if (Reflect.hasMetadata(METADATA.eventListener, method)) return '@OnEvent'
  if (Reflect.hasMetadata(METADATA.bullProcess, method)) return '@Process'
  return CLASS_KINDS.find(({ key, method }) => method === name && Reflect.hasMetadata(key, type))?.native
}
