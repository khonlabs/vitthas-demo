import { z } from 'zod'
import { CurrentUserSchema, NewAccountInputSchema, UserRoleSchema } from './account'

export const MemberSchema = CurrentUserSchema.extend({ joinedAt: z.number() })
export type Member = z.infer<typeof MemberSchema>

export const UpdateMemberInputSchema = z.object({ role: UserRoleSchema })

export const InviteInputSchema = z.object({ email: NewAccountInputSchema.shape.email, role: UserRoleSchema })
export type InviteInput = z.infer<typeof InviteInputSchema>

/** คำเชิญที่ยังไม่มีคนใช้ */
export const InvitationSchema = InviteInputSchema.extend({ id: z.string(), expiresAt: z.number() })
export type Invitation = z.infer<typeof InvitationSchema>

/** `token` ส่งกลับครั้งเดียวตอนสร้าง ฐานข้อมูลเก็บเฉพาะ hash หน้าเว็บนำไปต่อเป็นลิงก์ */
export const OneTimeLinkSchema = z.object({ token: z.string(), expiresAt: z.number() })
export type OneTimeLink = z.infer<typeof OneTimeLinkSchema>

/** สิ่งที่คนเปิดลิงก์เชิญเห็นก่อนสร้างบัญชี */
export const InvitationPreviewSchema = InviteInputSchema.extend({ invitedBy: z.string().nullable() })
export type InvitationPreview = z.infer<typeof InvitationPreviewSchema>

/** อีเมลมาจากคำเชิญ ลิงก์ที่หลุดไปจึงสร้างบัญชีเป็นชื่ออีเมลอื่นไม่ได้ */
export const AcceptInvitationInputSchema = NewAccountInputSchema.omit({ email: true })
export type AcceptInvitationInput = z.infer<typeof AcceptInvitationInputSchema>
