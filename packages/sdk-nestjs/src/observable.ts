import { chain, endWhenSettled, type Step } from '@vitthas/sdk'
import { isObservable, Observable, tap } from 'rxjs'

/** The work of an Observable starts when someone subscribes, not when it is created */
const observe = (step: Step, source: Observable<unknown>, fail = (error: unknown) => step.end(error)) =>
  new Observable((subscriber) => step.run(() => source.subscribe(subscriber))).pipe(
    tap({ error: fail, finalize: () => step.end() }),
  )

/** NestJS methods can return an Observable instead of a Promise. A Subject has to be returned as is, because callers may use `next()`. */
export const endWithResult = <T>(step: Step, result: T): T =>
  isObservable(result) && result.constructor === Observable
    ? (observe(step, result) as T)
    : endWhenSettled(step, result)

function endWithStreamOf<T>(step: Step, result: T, fail?: (error: unknown) => void): T {
  if (isObservable(result)) return observe(step, result, fail) as T
  if (!(result instanceof Promise)) return endWhenSettled(step, result)
  return chain(
    result,
    (stream) => endWithStreamOf(step, stream, fail),
    (error) => step.end(error),
  ) as T
}

/** An interceptor can return an Observable or a Promise of one, but only NestJS subscribes to it */
export const endWithStream = <T>(step: Step, result: T) => endWithStreamOf(step, result)

/** An Observable that fails is how NestJS answers a message with an error. What went wrong is already recorded where it happened. */
export const endWithReply = <T>(step: Step, result: T) => endWithStreamOf(step, result, () => step.end())

/** A call that starts when someone subscribes to it, and again for every other subscriber */
export const traceSubscription = <T>(start: () => Step | undefined, source: Observable<T>) =>
  new Observable<T>((subscriber) => {
    const step = start()
    return (step ? (observe(step, source) as Observable<T>) : source).subscribe(subscriber)
  })
