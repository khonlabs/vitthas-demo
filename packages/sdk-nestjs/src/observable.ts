import { endWhenSettled, type Step } from '@vitthas/sdk'
import { isObservable, Observable, tap } from 'rxjs'

/** The work of an Observable starts when someone subscribes, not when it is created */
const observe = (step: Step, source: Observable<unknown>) =>
  new Observable((subscriber) => step.run(() => source.subscribe(subscriber))).pipe(
    tap({ error: (error) => step.end(error), finalize: () => step.end() }),
  )

/** NestJS methods can return an Observable instead of a Promise. A Subject has to be returned as is, because callers may use `next()`. */
export const endWithResult = <T>(step: Step, result: T): T =>
  isObservable(result) && result.constructor === Observable
    ? (observe(step, result) as T)
    : endWhenSettled(step, result)

/** An interceptor can return an Observable or a Promise of one, but only NestJS subscribes to it */
export function endWithStream<T>(step: Step, result: T): T {
  if (isObservable(result)) return observe(step, result) as T
  if (!(result instanceof Promise)) return endWhenSettled(step, result)
  return result.then(
    (stream) => endWithStream(step, stream),
    (error) => {
      step.end(error)
      throw error
    },
  ) as T
}
