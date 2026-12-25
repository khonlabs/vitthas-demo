import { z } from 'zod'

/** One account can be in several organizations. The role in each one is in `OrganizationSchema`. */
export const CurrentUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  /** The admin is the person who installed the system. They manage settings shared by every organization, but cannot see data of organizations they are not in. */
  isAdmin: z.boolean(),
})
export type CurrentUser = z.infer<typeof CurrentUserSchema>

/** What the web app needs to know before deciding which page to open */
export const SessionSchema = z.object({
  /** There are no accounts yet. The first person to open the page becomes the admin. */
  needsSetup: z.boolean(),
  user: CurrentUserSchema.nullable(),
})
export type Session = z.infer<typeof SessionSchema>

const EmailSchema = z.email('Enter a valid email, such as dev@example.com')
const UserNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter the name your team should see')
  .max(80, 'The name is longer than 80 characters')

export const PASSWORD_LENGTH = { min: 10, max: 128 } as const
const NewPasswordSchema = z
  .string()
  .min(PASSWORD_LENGTH.min, `The password needs at least ${PASSWORD_LENGTH.min} characters`)
  .max(PASSWORD_LENGTH.max, `The password is longer than ${PASSWORD_LENGTH.max} characters`)

export const SignInInputSchema = z.object({
  email: EmailSchema,
  password: z.string().min(1, 'Enter your password'),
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
  currentPassword: z.string().min(1, 'Enter your current password'),
  newPassword: NewPasswordSchema,
})
export type ChangePasswordInput = z.infer<typeof ChangePasswordInputSchema>

/** A link the admin sends to someone who forgot their password */
export const PasswordResetSchema = z.object({ name: z.string(), email: z.string() })
export type PasswordReset = z.infer<typeof PasswordResetSchema>

export const ResetPasswordInputSchema = z.object({ password: NewPasswordSchema })
export type ResetPasswordInput = z.infer<typeof ResetPasswordInputSchema>

/** `token` is returned once, on creation, and the database keeps only its hash. The web app turns it into a link. */
export const PasswordResetLinkSchema = z.object({ token: z.string(), expiresAt: z.number() })
export type PasswordResetLink = z.infer<typeof PasswordResetLinkSchema>
