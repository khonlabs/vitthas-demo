import { z } from 'zod'

export const SmtpSettingsSchema = z.object({
  host: z.string().trim().min(1, 'ใส่ที่อยู่ของเซิร์ฟเวอร์ เช่น smtp.example.com').max(253),
  /** 465 เข้ารหัสตั้งแต่เริ่มต่อ port อื่นเปลี่ยนเป็นเข้ารหัสหลังต่อแล้ว (STARTTLS) */
  port: z
    .number({ error: 'ใส่ port เป็นตัวเลข' })
    .int()
    .min(1, 'port ต้องอยู่ระหว่าง 1 ถึง 65535')
    .max(65535, 'port ต้องอยู่ระหว่าง 1 ถึง 65535'),
  /** ว่างเมื่อเซิร์ฟเวอร์ไม่ต้องเข้าสู่ระบบ */
  username: z.string().trim(),
  password: z.string(),
  from: z.string().trim().pipe(z.email('ใส่อีเมลให้ถูกต้อง เช่น alerts@example.com')),
})
export type SmtpSettings = z.infer<typeof SmtpSettingsSchema>

/** เซิร์ฟเวอร์ที่ใช้ส่งอีเมลแจ้งเตือน ใช้ร่วมกันทั้งระบบ */
export const SmtpSetting = { scope: 'instance', key: 'smtp', schema: SmtpSettingsSchema } as const

/** สิ่งที่ API ส่งกลับ รหัสผ่านบอกได้แค่ว่าตั้งไว้แล้ว */
export const EmailSettingsSchema = SmtpSettingsSchema.omit({ password: true }).extend({
  hasPassword: z.boolean(),
})
export type EmailSettings = z.infer<typeof EmailSettingsSchema>
