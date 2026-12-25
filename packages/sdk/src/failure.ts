import { type Span, SpanStatusCode } from '@opentelemetry/api'

/** `cause` ที่วนกลับมาหาตัวเองต้องไม่ทำให้ค้าง */
const MAX_CAUSES = 5

const FRAME = /^\s+at /

/** error ที่บันทึกแล้วในแต่ละ trace ตัวเดิมลอยผ่านหลายขั้นตอนแต่เป็นเหตุการณ์เดียว */
const recordedIn = new WeakMap<Error, string>()

const asStatus = (value: unknown) =>
  typeof value === 'number' && value >= 100 && value < 600 ? value : undefined

/** สถานะที่ตั้งใจตอบผู้เรียก เช่น NotFoundException ของ NestJS หรือ `throw status(404)` ของ Elysia */
function intendedStatus(thrown: unknown) {
  if (typeof thrown !== 'object' || thrown === null) return undefined
  // error ของ HTTP client มีสถานะของปลายทาง ไม่ใช่ของคำขอนี้
  if ('config' in thrown || 'request' in thrown) return undefined
  const { getStatus, statusCode, status, code } = thrown as Record<string, unknown>
  if (typeof getStatus === 'function') return asStatus(getStatus.call(thrown))
  // `status(404)` ของ Elysia ไม่ใช่ Error ส่วน `code` ของ Error เป็นรหัสของ library เช่น 112 ของ MongoDB
  return asStatus(statusCode ?? status ?? (thrown instanceof Error ? undefined : code))
}

/** ต่อที่อยู่หลายตัวไม่ได้ Node.js รวมเป็น AggregateError ที่ไม่มีข้อความ */
const causeOf = (error: Error) =>
  error instanceof AggregateError && !error.message ? error.errors[0] : error.cause

/** จากต้นเหตุออกมาหา error ที่แอปเห็น */
function causeChain(error: Error) {
  const chain = [error]
  for (
    let cause = causeOf(error);
    cause instanceof Error && chain.length < MAX_CAUSES;
    cause = causeOf(cause)
  ) {
    chain.unshift(cause)
  }
  return chain as [Error, ...Error[]]
}

const typeOf = (error: Error) => {
  const { code } = error as { code?: unknown }
  if (typeof code === 'string' && code) return code
  // class ที่สืบทอดจาก Error โดยไม่ตั้ง `name` ยังชื่อ Error อยู่
  return error.name === 'Error' ? error.constructor.name : error.name
}

/**
 * บันทึกต้นเหตุแทน error ที่ห่อมันไว้ `fetch failed` ไม่บอกอะไร และตัวห่อของ ORM บางตัวพิมพ์ค่าใน SQL ลงในข้อความ
 * แต่ stack ต่อจนถึงโค้ดของแอป เพราะต้นเหตุมักเกิดใน library ที่ไม่มีเฟรมของแอปเลย
 */
function recordException(span: Span, error: Error) {
  const chain = causeChain(error)
  const type = typeOf(chain[0])
  const frames = chain.flatMap(({ stack }) => stack?.split('\n').filter((line) => FRAME.test(line)) ?? [])
  span.addEvent('exception', {
    'exception.type': type,
    'exception.message': chain[0].message,
    'exception.stacktrace': [`${type}: ${chain[0].message}`, ...frames].join('\n'),
  })
}

/** สิ่งที่ถูกโยนไม่จำเป็นต้องเป็น Error object ที่ไม่รู้จักบอกได้แค่สถานะ เพราะข้างในอาจมีข้อมูลของผู้ใช้ */
function toError(thrown: unknown, status: number | undefined) {
  if (thrown instanceof Error) return thrown
  return new Error(typeof thrown === 'string' ? thrown : `HTTP ${status ?? 500}`)
}

/** การปฏิเสธคำขอด้วย 4xx คือแอปทำงานถูกต้อง จึงบอกแค่ว่าใครปฏิเสธ ไม่นับเป็นข้อผิดพลาด */
export function recordFailure(span: Span, thrown: unknown) {
  const status = intendedStatus(thrown)
  const error = toError(thrown, status)
  span.setAttribute('error.type', thrown instanceof Error ? typeOf(thrown) : (status?.toString() ?? 'Error'))
  if ((status ?? 500) < 500) return
  const [{ message }] = causeChain(error)
  span.setStatus({ code: SpanStatusCode.ERROR, message })
  const { traceId } = span.spanContext()
  if (recordedIn.get(error) === traceId) return
  recordedIn.set(error, traceId)
  recordException(span, error)
}
