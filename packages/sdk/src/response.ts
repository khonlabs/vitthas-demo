import type { ServerResponse } from 'node:http'
import { context } from '@opentelemetry/api'
import { getRPCMetadata } from '@opentelemetry/core'
import type { Step } from './step'

const openSteps = new WeakMap<ServerResponse, Step[]>()

/** A step that answers itself or loses the connection never calls the next one, so it ends together with the response */
export function endWithResponse(response: ServerResponse, step: Step) {
  const waiting = openSteps.get(response)
  if (waiting) {
    waiting.push(step)
    return
  }
  const steps = [step]
  openSteps.set(response, steps)
  const endAll = () => {
    for (const open of steps.splice(0)) open.end()
  }
  response.once('finish', endAll).once('close', endAll)
}

export type Next = (...signal: unknown[]) => unknown

/** Values Express uses to skip a route or router. They are not errors. */
const SKIP_SIGNALS: unknown[] = ['route', 'router']

/** A `(req, res, next)` step ends when it calls `next` or answers itself, whichever comes first */
export function traceMiddleware(
  step: Step | undefined,
  response: ServerResponse,
  next: Next,
  run: (next: Next) => unknown,
) {
  if (!step) return run(next)
  endWithResponse(response, step)
  const fail = (error: unknown) => {
    step.end(error)
    throw error
  }
  const leave: Next = (...signal) => {
    step.end(signal[0] && !SKIP_SIGNALS.includes(signal[0]) ? signal[0] : undefined)
    return step.exit(() => next(...signal))
  }
  try {
    const result = step.run(() => run(leave))
    return result instanceof Promise ? result.catch(fail) : result
  } catch (error) {
    return fail(error)
  }
}

/** The route pattern for the request span, such as `/orders/:id`. Without it every id would become its own route. */
export function setRoute(route: string) {
  const metadata = getRPCMetadata(context.active())
  if (metadata) metadata.route = route
}
