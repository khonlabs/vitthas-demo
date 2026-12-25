import { endWhenSettled, type Step } from '@vitthas/sdk'
import { isObservable, Observable, tap } from 'rxjs'

/** งานของ Observable เริ่มตอนมีคน subscribe ไม่ใช่ตอนถูกสร้าง */
const observe = (step: Step, source: Observable<unknown>) =>
  new Observable((subscriber) => step.run(() => source.subscribe(subscriber))).pipe(
    tap({ error: (error) => step.end(error), finalize: () => step.end() }),
  )

/** method ของ NestJS คืน Observable แทน Promise ได้ Subject ต้องส่งตัวเดิมกลับ เพราะผู้เรียกอาจใช้ `next()` */
export const endWithResult = <T>(step: Step, result: T): T =>
  isObservable(result) && result.constructor === Observable
    ? (observe(step, result) as T)
    : endWhenSettled(step, result)

/** interceptor คืนได้ทั้ง Observable และ Promise ของ Observable แต่มีแค่ NestJS ที่ subscribe */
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
