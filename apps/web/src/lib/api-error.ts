/** ข้อความมาจาก `detail` ที่ API เขียนไว้ให้ผู้ใช้อ่าน จึงแสดงบนหน้าจอได้เลย */
export class ApiError extends Error {
  readonly name = 'ApiError'
  constructor(
    /** HTTP status หรือ 0 เมื่อติดต่อเซิร์ฟเวอร์ไม่ได้ */
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

const hasStatus = (error: unknown, status: number): error is ApiError =>
  error instanceof ApiError && error.status === status

/** session หมดอายุหรือถูกยกเลิก */
export const isSignedOut = (error: unknown) => hasStatus(error, 401)

/** ข้อมูลเพิ่งเข้ามาและ worker ยังบันทึกไม่เสร็จ ลองใหม่ในไม่กี่วินาทีจะสำเร็จ */
export const isStillSaving = (error: unknown) => hasStatus(error, 409)

/** ลิงก์ใช้ครั้งเดียวที่หมดอายุหรือถูกใช้ไปแล้ว */
export const isExpired = (error: unknown) => hasStatus(error, 410)

/** เปิดส่วนที่ให้เฉพาะเจ้าขององค์กรหรือผู้ดูแลระบบ */
export const isForbidden = (error: unknown) => hasStatus(error, 403)

/** API ส่วนนี้ยังไม่ได้เขียนการทำงาน ดู docs/wiki/plan.md */
export const isNotBuilt = (error: unknown): error is ApiError => hasStatus(error, 501)

/** ลองใหม่มีโอกาสสำเร็จเฉพาะเมื่อปัญหาเป็นเรื่องชั่วคราว */
export const isTemporary = (error: unknown) =>
  !(error instanceof ApiError) || (error.status !== 501 && (error.status === 0 || error.status >= 500))
