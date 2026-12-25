import {
  endWhenSettled,
  NOTABLE_MS,
  replaceMethods,
  safely,
  startStep,
  traceCall,
  wrapFunction,
} from '@vitthas/sdk'
import type { Context } from './hono'

const BODY_READERS = ['json', 'text', 'arrayBuffer', 'bytes', 'blob', 'formData']

const traced = new WeakSet<object>()

/**
 * Times how long the app waits for the body, which is up to the caller and not to the app. `c.req` of every request has the same prototype.
 * A body that cannot be read is not recorded here, because the app often expects that. If it does not, the handler fails.
 */
export function traceInput(hono: Context, onValidated: (target: string) => void) {
  const kind = Object.getPrototypeOf(hono) as object
  if (traced.has(kind)) return
  traced.add(kind)
  replaceMethods(Object.getPrototypeOf(hono.req) as object, (name, method) => {
    if (name === 'addValidatedData')
      return wrapFunction(method, (call, [target]) => {
        safely(() => onValidated(String(target)))
        return call()
      })
    if (!BODY_READERS.includes(name)) return undefined
    return wrapFunction(method, (call) =>
      traceCall(
        startStep({ name: 'parse body', layer: 'pipe', native: `c.req.${name}()`, notableMs: NOTABLE_MS }),
        call,
        (step, body) => endWhenSettled(step, body, () => step.end()),
      ),
    )
  })
}
