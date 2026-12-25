import {
  type AnyFunction,
  endWhenSettled,
  NOTABLE_MS,
  safely,
  startJob,
  type StepOptions,
  traceCall,
} from '@vitthas/sdk'
import type { App, Route } from './app'
import { surround } from './hooks'
import { isIterating, trackIterator } from './stream'

type Methods = Record<string, unknown>

function traceMethod(owner: Methods, method: string, job: Omit<StepOptions, 'layer'>) {
  const original = owner[method]
  if (typeof original !== 'function') return
  const traced = surround(original as AnyFunction, (run) =>
    traceCall(startJob(job), run, (step, answer) => {
      if (!isIterating(answer)) return endWhenSettled(step, answer)
      // A message handler can answer with several messages by being a generator
      safely(() => trackIterator(answer, () => step))
      return answer
    }),
  )
  Reflect.set(owner, method, traced)
}

/** A connection can stay open for hours, so every message is a trace of its own. Elysia looks these methods up on each call. */
export function traceSocket({ path, hooks: { websocket } }: Route) {
  if (!websocket) return
  const socket = websocket as Methods
  const name = `WS ${path}`
  traceMethod(socket, 'message', { name: `${name} message`, native: 'WebSocket message' })
  for (const event of ['open', 'close']) {
    traceMethod(socket, event, {
      name: `${name} ${event}`,
      native: `WebSocket ${event}`,
      notableMs: NOTABLE_MS,
    })
  }
}

/** Jobs of `@elysiajs/cron`, which keeps them in the store */
export function traceCron({ singleton }: App) {
  for (const [name, job] of Object.entries((singleton.store.cron ?? {}) as Record<string, Methods>)) {
    traceMethod(job, 'fn', { name, native: 'cron' })
  }
}
