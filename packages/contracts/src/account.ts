import { z } from 'zod'

export const UserRoleSchema = z.enum(['owner', 'member'])
export type UserRole = z.infer<typeof UserRoleSchema>

export const CurrentUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: UserRoleSchema,
})
export type CurrentUser = z.infer<typeof CurrentUserSchema>

/** สิ่งที่หน้าเว็บต้องรู้ก่อนเลือกว่าจะพาไปหน้าไหน */
export const SessionSchema = z.object({
  /** ยังไม่มีบัญชีในระบบ คนที่เปิดคนแรกจะได้สร้างบัญชีเจ้าของ */
  needsOwner: z.boolean(),
  user: CurrentUserSchema.nullable(),
})
export type Session = z.infer<typeof SessionSchema>

export const SignInInputSchema = z.object({
  email: z.email('ใส่อีเมลให้ถูกต้อง เช่น dev@example.com'),
  password: z.string().min(1, 'ใส่รหัสผ่าน'),
})
export type SignInInput = z.infer<typeof SignInInputSchema>

export const NewAccountInputSchema = z.object({
  name: z.string().trim().min(1, 'ใส่ชื่อที่อยากให้ทีมเห็น').max(80, 'ชื่อยาวเกิน 80 ตัวอักษร'),
  email: z.email('ใส่อีเมลให้ถูกต้อง เช่น dev@example.com'),
  password: z.string().min(10, 'รหัสผ่านต้องยาวอย่างน้อย 10 ตัวอักษร').max(128, 'รหัสผ่านยาวเกิน 128 ตัวอักษร'),
})
export type NewAccountInput = z.infer<typeof NewAccountInputSchema>
