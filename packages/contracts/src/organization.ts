import { z } from 'zod'
import { CurrentUserSchema, NewAccountInputSchema } from './account'

/** เจ้าของจัดการสมาชิกและองค์กรได้ สมาชิกดูและแก้ทุกโปรเจกต์ในองค์กรได้ */
export const OrganizationRoleSchema = z.enum(['owner', 'member'])
export type OrganizationRole = z.infer<typeof OrganizationRoleSchema>

export const OrganizationSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** บทบาทของคนที่ถาม */
  role: OrganizationRoleSchema,
})
export type Organization = z.infer<typeof OrganizationSchema>

export const OrganizationInputSchema = z.object({
  name: z.string().trim().min(1, 'ตั้งชื่อองค์กร').max(60, 'ชื่อยาวเกิน 60 ตัวอักษร'),
})
export type OrganizationInput = z.infer<typeof OrganizationInputSchema>

export const CreatedOrganizationSchema = OrganizationSchema.pick({ id: true })

/** บัญชีแรกของระบบเริ่มพร้อมองค์กรแรก จึงสร้างโปรเจกต์ต่อได้เลย */
export const SetupInputSchema = NewAccountInputSchema.extend({
  organization: OrganizationInputSchema.shape.name,
})
export type SetupInput = z.infer<typeof SetupInputSchema>

export const MemberSchema = CurrentUserSchema.omit({ isAdmin: true }).extend({
  role: OrganizationRoleSchema,
  joinedAt: z.number(),
})
export type Member = z.infer<typeof MemberSchema>

export const UpdateMemberInputSchema = z.object({ role: OrganizationRoleSchema })

export const InviteInputSchema = z.object({
  email: NewAccountInputSchema.shape.email,
  role: OrganizationRoleSchema,
})
export type InviteInput = z.infer<typeof InviteInputSchema>

/** คำเชิญที่ยังไม่มีคนใช้ `token` อยู่ในลิงก์ที่เจ้าของคัดลอกไปส่ง คัดลอกซ้ำได้จนกว่าจะหมดอายุ */
export const InvitationSchema = InviteInputSchema.extend({
  id: z.string(),
  token: z.string(),
  expiresAt: z.number(),
})
export type Invitation = z.infer<typeof InvitationSchema>

/** สิ่งที่คนเปิดลิงก์เชิญเห็นก่อนเข้าร่วม */
export const InvitationPreviewSchema = InviteInputSchema.extend({
  organization: OrganizationSchema.pick({ id: true, name: true }),
  invitedBy: z.string().nullable(),
  /** อีเมลนี้มีบัญชีแล้ว ให้เข้าสู่ระบบแทนการสร้างบัญชี */
  hasAccount: z.boolean(),
})
export type InvitationPreview = z.infer<typeof InvitationPreviewSchema>

/** อีเมลมาจากคำเชิญ ลิงก์ที่หลุดไปจึงสร้างบัญชีเป็นชื่ออีเมลอื่นไม่ได้ */
export const AcceptInvitationInputSchema = NewAccountInputSchema.omit({ email: true })
export type AcceptInvitationInput = z.infer<typeof AcceptInvitationInputSchema>
