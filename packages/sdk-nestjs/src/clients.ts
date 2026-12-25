import { SpanKind } from '@opentelemetry/api'
import {
  type AnyFunction,
  replaceMethods,
  sendContext,
  startStep,
  traceCall,
  wrapFunction,
} from '@vitthas/sdk'
import type { Observable } from 'rxjs'
import { nameOfPattern } from './names'
import { traceSubscription } from './observable'
import { loadOptional } from './optional'

const CLIENT = 'ClientProxy'

type Packet = { metadata?: Record<string, string> }
type GrpcClient = { onDispatchHook?: () => void }

/** `send` waits for an answer, and starts again for every subscriber */
const traceSend = (send: AnyFunction) =>
  wrapFunction(send, (call, [pattern]) =>
    traceSubscription(
      () =>
        startStep({
          name: `send ${nameOfPattern(pattern)}`,
          layer: 'external',
          native: CLIENT,
          kind: SpanKind.CLIENT,
        }),
      call(),
    ),
  )

/** `emit` starts right away, whether or not anyone subscribes, and nobody waits for the handler */
const traceEmit = (emit: AnyFunction) =>
  wrapFunction(emit, (call, [pattern]) =>
    traceCall(
      startStep({
        name: `emit ${nameOfPattern(pattern)}`,
        layer: 'external',
        native: CLIENT,
        kind: SpanKind.PRODUCER,
      }),
      call,
      (step, sent: Observable<unknown>) => {
        sent.subscribe({ error: (error) => step.end(error), complete: () => step.end() })
        return sent
      },
    ),
  )

/** What the app set itself stays. NestJS carries the rest in the way of each transport, such as headers. */
const linkPacket = (createPacket: AnyFunction) =>
  wrapFunction(createPacket, (call) => {
    const packet: Packet = call()
    const sent = sendContext()
    if (Object.keys(sent).length) packet.metadata = { ...sent, ...packet.metadata }
    return packet
  })

/** gRPC has a method for every method of the service instead of `send`, and only makes a packet when there is a hook */
const traceGrpcMethod = (createMethod: AnyFunction) =>
  wrapFunction(createMethod, (call, [client, method], self) => {
    const proxy = self as GrpcClient
    proxy.onDispatchHook ??= () => {}
    const path = String(client[method]?.path ?? method).replace(/^\//, '')
    return wrapFunction(call(), (request) =>
      traceSubscription(
        () =>
          startStep({ name: `send ${path}`, layer: 'external', native: 'ClientGrpc', kind: SpanKind.CLIENT }),
        request(),
      ),
    )
  })

/** Messages to other services, which continue the trace there. NestJS before 12.0.4 cannot carry it, so the other side gets its own trace. */
export function traceClients() {
  const base = loadOptional<{ ClientProxy: { prototype: object } }>(
    '@nestjs/microservices/client/client-proxy.js',
  )
  if (!base) return
  const canCarry = 'setOnDispatchHook' in base.ClientProxy.prototype
  replaceMethods(base.ClientProxy.prototype, (name, original) => {
    if (name === 'send') return traceSend(original)
    if (name === 'emit') return traceEmit(original)
    return name === 'createPacket' && canCarry ? linkPacket(original) : undefined
  })
  const grpc = loadOptional<{ ClientGrpcProxy: { prototype: object } }>(
    '@nestjs/microservices/client/client-grpc.js',
  )
  if (!grpc) return
  replaceMethods(grpc.ClientGrpcProxy.prototype, (name, original) =>
    name === 'createServiceMethod' ? traceGrpcMethod(original) : undefined,
  )
}
