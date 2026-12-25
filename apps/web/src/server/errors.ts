import { HTTPError } from 'elysia'

/* ข้อความใน `detail` แสดงให้ผู้ใช้เห็นตรง ๆ จึงต้องบอกว่าเกิดอะไรและทำอะไรต่อได้ */

export class NotFoundError extends HTTPError.id('not-found', 404) {
  readonly detail = 'ไม่พบสิ่งที่คุณเปิด ลิงก์อาจพิมพ์ผิดหรือข้อมูลหมดอายุไปแล้ว'
}

export class OwnerOnlyError extends HTTPError.id('owner-only', 403) {
  readonly detail = 'เฉพาะเจ้าของระบบที่ใช้ส่วนนี้ได้ ขอให้เจ้าของทำให้หรือปรับบทบาทของคุณ'
}

export class ForeignOriginError extends HTTPError.id('foreign-origin', 403) {
  readonly detail = 'คำขอนี้มาจากที่อยู่อื่นจึงไม่ทำให้ ถ้า Vitthas อยู่หลัง reverse proxy ให้ตั้ง PUBLIC_URL เป็นที่อยู่ที่คุณเปิด'
}

/** worker บันทึกข้อผิดพลาดใหม่เป็นปัญหาทุกไม่กี่วินาที หน้าเว็บจึงเห็นก่อนได้ */
export class IssueNotSavedError extends HTTPError.id('issue-not-saved', 409) {
  readonly detail = 'ระบบกำลังบันทึกข้อผิดพลาดนี้ ลองใหม่ในอีกไม่กี่วินาที'
}

export class OwnerExistsError extends HTTPError.id('owner-exists', 409) {
  readonly detail = 'ระบบนี้มีเจ้าของแล้ว ให้เข้าสู่ระบบ หรือขอลิงก์เชิญจากเจ้าของ'
}

export class EmailTakenError extends HTTPError.id('email-taken', 409) {
  readonly detail = 'อีเมลนี้มีบัญชีอยู่แล้ว'
}

export class LastOwnerError extends HTTPError.id('last-owner', 409) {
  readonly detail = 'ระบบต้องมีเจ้าของอย่างน้อยหนึ่งคน ตั้งคนอื่นเป็นเจ้าของก่อน'
}

export class WrongPasswordError extends HTTPError.id('wrong-password', 400) {
  readonly detail = 'รหัสผ่านปัจจุบันไม่ถูกต้อง'
}

export class LinkExpiredError extends HTTPError.id('link-expired', 410) {
  readonly detail = 'ลิงก์นี้หมดอายุหรือถูกใช้ไปแล้ว ขอลิงก์ใหม่จากเจ้าของระบบ'
}

/** สัญญาของ API ส่วนนี้พร้อมแล้ว แต่ยังไม่ได้เขียนการทำงาน ดู docs/wiki/plan.md */
export class NotBuiltError extends HTTPError.id('not-built', 501) {
  readonly detail = 'ส่วนนี้กำลังพัฒนา'
}
