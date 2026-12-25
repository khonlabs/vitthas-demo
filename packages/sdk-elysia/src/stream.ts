import { safely, startStep, type Step } from '@vitthas/sdk'

type Method = (...args: unknown[]) => unknown
type Iterating = { next: Method; return?: Method }

export const isIterating = (answer: unknown): answer is Iterating =>
  typeof answer === 'object' &&
  answer !== null &&
  'next' in answer &&
  typeof answer.next === 'function' &&
  (Symbol.asyncIterator in answer || Symbol.iterator in answer)

const isDone = (result: unknown) => (result as { done?: boolean } | undefined)?.done === true

/**
 * Runs every read of a streamed answer inside one step, which ends when there is nothing left, it broke, or it was stopped.
 * Only the methods of this iterator change, because Elysia and the app may keep more on it, such as the mark of `sse()`.
 */
export function trackIterator(iterator: Iterating, open: () => Step | undefined) {
  let step: Step | undefined
  const end = (error?: unknown) => safely(() => step?.end(error))
  const read = (method: Method, isLast: (result: unknown) => boolean) =>
    function (this: unknown, ...args: unknown[]) {
      step ??= safely(open)
      if (!step) return method.apply(iterator, args)
      const check = (result: unknown) => {
        if (isLast(result)) end()
      }
      try {
        const result = step.run(() => method.apply(iterator, args))
        if (result instanceof Promise) result.then(check, end)
        else check(result)
        return result
      } catch (error) {
        end(error)
        throw error
      }
    }
  const replace = (name: 'next' | 'return', value: Method) =>
    Reflect.defineProperty(iterator, name, { configurable: true, writable: true, value })
  const { next, return: stop } = iterator
  replace('next', read(next, isDone))
  if (stop)
    replace(
      'return',
      read(stop, () => true),
    )
  return end
}

/** A stream can stay open for hours after the answer started, so it has a step of its own next to the handler */
export function traceStream(iterator: Iterating, request: Request) {
  const end = trackIterator(iterator, () =>
    startStep({ name: 'stream response', layer: 'handler', native: 'streamed response' }),
  )
  // Elysia stops reading when the caller has left, but notices it only at the next part, which may never come
  request.signal?.addEventListener('abort', () => end(), { once: true })
}
