import { z } from 'zod'

export const AiProviderSchema = z.enum([
  'anthropic',
  'openai',
  'google',
  /** เซิร์ฟเวอร์ใดก็ได้ที่ใช้ API แบบเดียวกับ OpenAI เช่น Ollama ที่รันในเครื่องเดียวกัน */
  'compatible',
])
export type AiProvider = z.infer<typeof AiProviderSchema>

/** ผู้ให้บริการ AI ของทั้งระบบ เก็บผ่าน `context.settings` ซึ่งเข้ารหัสทั้งก้อน */
export const AiSetting = {
  key: 'ai',
  schema: z.object({
    provider: AiProviderSchema,
    model: z.string(),
    /** null ได้เฉพาะ `compatible` เพราะเซิร์ฟเวอร์ที่รันเองมักไม่ต้องใช้ key */
    apiKey: z.string().nullable(),
    /** มีเฉพาะ `compatible` */
    baseUrl: z.string().nullable(),
  }),
}
export type AiConnection = z.infer<typeof AiSetting.schema>

/** สิ่งที่หน้าตั้งค่าเห็น API key ไม่ออกจากเซิร์ฟเวอร์อีกหลังบันทึก */
export const AiSettingViewSchema = AiSetting.schema.omit({ apiKey: true }).extend({ hasApiKey: z.boolean() })
export type AiSettingView = z.infer<typeof AiSettingViewSchema>

/** null คือยังไม่ได้เชื่อมต่อ ห่อไว้เพราะ API ส่ง null เปล่า ๆ เป็นข้อความว่าง */
export const AiSettingStateSchema = z.object({ connected: AiSettingViewSchema.nullable() })

export const SaveAiSettingInputSchema = z
  .object({
    provider: AiProviderSchema,
    model: z.string().trim().min(1, 'ใส่ชื่อโมเดล').max(200),
    /** เว้นว่างคือใช้ key เดิม */
    apiKey: z.string().trim().max(500),
    baseUrl: z.string().trim().max(500),
  })
  .refine(
    ({ provider, baseUrl }) =>
      provider !== 'compatible' || z.url({ protocol: /^https?$/ }).safeParse(baseUrl).success,
    { path: ['baseUrl'], error: 'ใส่ที่อยู่ให้ครบ เช่น http://localhost:11434/v1' },
  )
export type SaveAiSettingInput = z.infer<typeof SaveAiSettingInputSchema>
