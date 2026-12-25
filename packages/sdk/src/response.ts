import type { ServerResponse } from 'node:http'
import { context } from '@opentelemetry/api'
import { getRPCMetadata } from '@opentelemetry/core'
import type { Step } from './step'

const openSteps = new WeakMap<ServerResponse, Step[]>()

/** ขั้นตอนที่ตอบเองหรือถูกตัดสายจะไม่เรียกขั้นตอนถัดไป จึงจบพร้อมกับคำตอบ */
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

/** ค่าที่ Express ใช้สั่งให้ข้าม route หรือ router ไม่ใช่ error */
const SKIP_SIGNALS: unknown[] = ['route', 'router']

/** ขั้นตอนแบบ `(req, res, next)` จบเมื่อเรียก `next` หรือเมื่อตอบกลับเอง แล้วแต่อย่างใดเกิดก่อน */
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

/** รูปแบบของ route ที่ span ของคำขอใช้ เช่น `/orders/:id` ไม่บอกแล้วแต่ละ id จะกลายเป็นคนละ route */
export function setRoute(route: string) {
  const metadata = getRPCMetadata(context.active())
  if (metadata) metadata.route = route
}
