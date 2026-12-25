import { HTTPError } from 'elysia'

/* ข้อความใน `detail` แสดงให้ผู้ใช้เห็นตรง ๆ จึงต้องบอกว่าเกิดอะไรและทำอะไรต่อได้ */

export class NotFoundError extends HTTPError.id('not-found', 404) {
  readonly detail = 'ไม่พบสิ่งที่คุณเปิด ลิงก์อาจพิมพ์ผิดหรือข้อมูลหมดอายุไปแล้ว'
}

export class AdminOnlyError extends HTTPError.id('admin-only', 403) {
  readonly detail = 'เฉพาะผู้ดูแลระบบที่ใช้ส่วนนี้ได้ คือคนที่ติดตั้ง Vitthas'
}

export class OwnerOnlyError extends HTTPError.id('owner-only', 403) {
  readonly detail = 'เฉพาะเจ้าขององค์กรที่ทำได้ ขอให้เจ้าของทำให้หรือปรับบทบาทของคุณ'
}

export class ForeignOriginError extends HTTPError.id('foreign-origin', 403) {
  readonly detail = 'คำขอนี้มาจากที่อยู่อื่นจึงไม่ทำให้ ถ้า Vitthas อยู่หลัง reverse proxy ให้ตั้ง PUBLIC_URL เป็นที่อยู่ที่คุณเปิด'
}

/** worker บันทึกข้อผิดพลาดใหม่เป็นปัญหาทุกไม่กี่วินาที หน้าเว็บจึงเห็นก่อนได้ */
export class IssueNotSavedError extends HTTPError.id('issue-not-saved', 409) {
  readonly detail = 'ระบบกำลังบันทึกข้อผิดพลาดนี้ ลองใหม่ในอีกไม่กี่วินาที'
}

export class AlreadySetUpError extends HTTPError.id('already-set-up', 409) {
  readonly detail = 'ระบบนี้มีคนตั้งค่าไปแล้ว ให้เข้าสู่ระบบ หรือขอลิงก์เชิญจากคนที่ติดตั้ง'
}

export class EmailTakenError extends HTTPError.id('email-taken', 409) {
  readonly detail = 'อีเมลนี้มีบัญชีอยู่แล้ว'
}

export class AlreadyMemberError extends HTTPError.id('already-member', 409) {
  readonly detail = 'คนที่ใช้อีเมลนี้อยู่ในองค์กรแล้ว'
}

export class LastOwnerError extends HTTPError.id('last-owner', 409) {
  readonly detail = 'องค์กรต้องมีเจ้าของอย่างน้อยหนึ่งคน ตั้งคนอื่นเป็นเจ้าของก่อน'
}

export class WrongAccountError extends HTTPError.id('wrong-account', 403) {
  readonly detail = 'ลิงก์นี้เชิญอีเมลอื่น เข้าสู่ระบบด้วยอีเมลที่ได้รับเชิญก่อน'
}

export class WrongPasswordError extends HTTPError.id('wrong-password', 400) {
  readonly detail = 'รหัสผ่านปัจจุบันไม่ถูกต้อง'
}

export class LinkExpiredError extends HTTPError.id('link-expired', 410) {
  readonly detail = 'ลิงก์นี้หมดอายุหรือถูกใช้ไปแล้ว ขอลิงก์ใหม่จากคนที่ส่งให้'
}

export class AiNotConnectedError extends HTTPError.id('ai-not-connected', 409) {
  readonly detail = 'AI is not connected yet. An owner of this organization can connect it in Settings.'
}

/** ลองเชื่อมต่อจริงแล้วไม่ผ่าน ข้อความจึงต่างไปตามสาเหตุ */
export class AiConnectionError extends HTTPError.id('ai-connection', 422) {
  constructor(readonly detail: string) {
    super()
  }
}

/** รหัสที่บันทึกไว้ใช้ได้กับเซิร์ฟเวอร์เดิมเท่านั้น ไม่อย่างนั้นเปลี่ยนที่อยู่แล้วรหัสจะรั่วไปที่ใหม่ */
export class SmtpPasswordRequiredError extends HTTPError.id('smtp-password-required', 422) {
  readonly detail = 'ใส่รหัสผ่านด้วย เพราะยังไม่มีรหัสที่บันทึกไว้สำหรับเซิร์ฟเวอร์และชื่อผู้ใช้นี้'
}

/** ใช้ 422 เพราะ reverse proxy บางตัวแทนที่คำตอบ 502 ด้วยหน้าของตัวเอง ผู้ใช้จะไม่เห็นสาเหตุ */
export class NotDeliveredError extends HTTPError.id('not-delivered', 422) {
  constructor(readonly detail: string) {
    super()
  }
}
