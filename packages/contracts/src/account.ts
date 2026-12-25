import { z } from 'zod'

/** บัญชีหนึ่งอยู่ได้หลายองค์กร บทบาทในแต่ละองค์กรอยู่ที่ `OrganizationSchema` */
export const CurrentUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  /** ผู้ดูแลระบบคือคนที่ติดตั้ง ตั้งค่าที่ทุกองค์กรใช้ร่วมกันได้ แต่ไม่เห็นข้อมูลขององค์กรที่ไม่ได้เป็นสมาชิก */
  isAdmin: z.boolean(),
})
export type CurrentUser = z.infer<typeof CurrentUserSchema>

/** สิ่งที่หน้าเว็บต้องรู้ก่อนเลือกว่าจะพาไปหน้าไหน */
export const SessionSchema = z.object({
  /** ยังไม่มีบัญชีในระบบ คนที่เปิดคนแรกได้เป็นผู้ดูแลระบบ */
  needsSetup: z.boolean(),
  user: CurrentUserSchema.nullable(),
})
export type Session = z.infer<typeof SessionSchema>

const EmailSchema = z.email('ใส่อีเมลให้ถูกต้อง เช่น dev@example.com')
const UserNameSchema = z.string().trim().min(1, 'ใส่ชื่อที่อยากให้ทีมเห็น').max(80, 'ชื่อยาวเกิน 80 ตัวอักษร')

export const PASSWORD_LENGTH = { min: 10, max: 128 } as const
const NewPasswordSchema = z
  .string()
  .min(PASSWORD_LENGTH.min, `รหัสผ่านต้องยาวอย่างน้อย ${PASSWORD_LENGTH.min} ตัวอักษร`)
  .max(PASSWORD_LENGTH.max, `รหัสผ่านยาวเกิน ${PASSWORD_LENGTH.max} ตัวอักษร`)

export const SignInInputSchema = z.object({
  email: EmailSchema,
  password: z.string().min(1, 'ใส่รหัสผ่าน'),
})
export type SignInInput = z.infer<typeof SignInInputSchema>

export const NewAccountInputSchema = z.object({
  name: UserNameSchema,
  email: EmailSchema,
  password: NewPasswordSchema,
})
export type NewAccountInput = z.infer<typeof NewAccountInputSchema>

export const ProfileInputSchema = NewAccountInputSchema.pick({ name: true, email: true })
export type ProfileInput = z.infer<typeof ProfileInputSchema>

export const ChangePasswordInputSchema = z.object({
  currentPassword: z.string().min(1, 'ใส่รหัสผ่านปัจจุบัน'),
  newPassword: NewPasswordSchema,
})
export type ChangePasswordInput = z.infer<typeof ChangePasswordInputSchema>

/** ลิงก์ที่ผู้ดูแลระบบส่งให้คนที่ลืมรหัสผ่าน */
export const PasswordResetSchema = z.object({ name: z.string(), email: z.string() })
export type PasswordReset = z.infer<typeof PasswordResetSchema>

export const ResetPasswordInputSchema = z.object({ password: NewPasswordSchema })
export type ResetPasswordInput = z.infer<typeof ResetPasswordInputSchema>

/** `token` ส่งกลับครั้งเดียวตอนสร้าง ฐานข้อมูลเก็บเฉพาะ hash หน้าเว็บนำไปต่อเป็นลิงก์ */
export const PasswordResetLinkSchema = z.object({ token: z.string(), expiresAt: z.number() })
export type PasswordResetLink = z.infer<typeof PasswordResetLinkSchema>
