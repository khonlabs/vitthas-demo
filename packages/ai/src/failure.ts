import { APICallError, NoObjectGeneratedError, NoOutputGeneratedError, RetryError } from 'ai'

/** AI ตอบแล้วแต่ไม่เหลือข้อที่หลักฐานรองรับ */
export class UngroundedError extends Error {
  override name = 'UngroundedError'
  constructor(readonly problems: string[]) {
    super(`คำตอบไม่มีหลักฐานรองรับ: ${problems.join(' | ')}`)
  }
}

const MAX_DETAIL = 300

/** Google ตอบ 400 เมื่อ key ผิด ผู้ให้บริการอื่นตอบ 401 หรือ 403 */
const isBadKey = ({ statusCode, responseBody }: APICallError) =>
  statusCode === 401 || statusCode === 403 || !!responseBody?.includes('API_KEY_INVALID')

function callFailure(error: APICallError) {
  const { statusCode } = error
  if (statusCode === undefined) return 'ติดต่อผู้ให้บริการ AI ไม่ได้ ตรวจที่อยู่และการเชื่อมต่ออินเทอร์เน็ตของเซิร์ฟเวอร์'
  if (isBadKey(error)) return 'ผู้ให้บริการ AI ไม่รับ API key นี้ ตรวจ key และสิทธิ์ของ key'
  if (statusCode === 404) return 'ไม่พบโมเดลหรือที่อยู่นี้ที่ผู้ให้บริการ AI ตรวจชื่อโมเดลอีกครั้ง'
  if (statusCode === 429) return 'ใช้ครบโควตาของผู้ให้บริการ AI แล้ว รอสักครู่หรือตรวจยอดเงินในบัญชี'
  if (statusCode >= 500) return 'ผู้ให้บริการ AI ขัดข้องอยู่ ลองใหม่ภายหลัง'
  return `ผู้ให้บริการ AI ไม่รับคำขอ: ${error.message.slice(0, MAX_DETAIL)}`
}

/** บอกผู้ใช้ว่าต้องทำอะไรต่อ null คือไม่ใช่ความผิดพลาดที่มาจาก AI */
export function failureMessage(error: unknown): string | null {
  if (RetryError.isInstance(error)) return failureMessage(error.lastError)
  if (APICallError.isInstance(error)) return callFailure(error)
  if (error instanceof UngroundedError)
    return 'AI ตอบโดยอ้างสิ่งที่ไม่มีในหลักฐาน จึงไม่แสดงคำตอบนั้น ลองใหม่หรือใช้โมเดลที่เก่งกว่านี้'
  if (NoObjectGeneratedError.isInstance(error))
    return 'โมเดลนี้ตอบไม่ตรงรูปแบบที่กำหนด ใช้โมเดลที่รองรับ structured output'
  if (NoOutputGeneratedError.isInstance(error)) return 'โมเดลไม่ให้คำตอบ ลองใหม่หรือใช้โมเดลอื่น'
  if (error instanceof DOMException && error.name === 'TimeoutError')
    return 'AI ใช้เวลานานเกินไป ลองใหม่หรือใช้โมเดลที่เร็วกว่านี้'
  return null
}
