import { HTTPError } from 'elysia'

/* ข้อความใน `detail` แสดงให้ผู้ใช้เห็นตรง ๆ จึงต้องบอกว่าเกิดอะไรและทำอะไรต่อได้ */

export class NotFoundError extends HTTPError.id('not-found', 404) {
  readonly detail = 'ไม่พบสิ่งที่คุณเปิด ลิงก์อาจพิมพ์ผิดหรือข้อมูลหมดอายุไปแล้ว'
}

export class OwnerExistsError extends HTTPError.id('owner-exists', 409) {
  readonly detail = 'ระบบนี้มีเจ้าของแล้ว ให้เข้าสู่ระบบ หรือขอลิงก์เชิญจากเจ้าของ'
}

/** สัญญาของ API ส่วนนี้พร้อมแล้ว แต่ยังไม่ได้เขียนการทำงาน ดู docs/wiki/plan.md */
export class NotBuiltError extends HTTPError.id('not-built', 501) {
  readonly detail = 'ส่วนนี้กำลังพัฒนา'
}
