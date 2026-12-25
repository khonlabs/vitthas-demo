import { z } from 'zod'

export const SmtpSettingsSchema = z.object({
  host: z.string().trim().min(1, 'Enter the server address, such as smtp.example.com').max(253),
  /** 465 encrypts from the start. Other ports switch to encryption after connecting (STARTTLS). */
  port: z
    .number({ error: 'Enter the port as a number' })
    .int()
    .min(1, 'The port must be between 1 and 65535')
    .max(65535, 'The port must be between 1 and 65535'),
  /** Empty when the server needs no sign in */
  username: z.string().trim(),
  password: z.string(),
  from: z.string().trim().pipe(z.email('Enter a valid email, such as alerts@example.com')),
})
export type SmtpSettings = z.infer<typeof SmtpSettingsSchema>

/** The server that sends alert emails, shared by the whole system */
export const SmtpSetting = { scope: 'instance', key: 'smtp', schema: SmtpSettingsSchema } as const

/** What the API returns. It only says whether a password is set. */
export const EmailSettingsSchema = SmtpSettingsSchema.omit({ password: true }).extend({
  hasPassword: z.boolean(),
})
export type EmailSettings = z.infer<typeof EmailSettingsSchema>
