import { createAnthropic } from '@ai-sdk/anthropic'
import { createGoogle } from '@ai-sdk/google'
import { createOpenAI } from '@ai-sdk/openai'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import type { AiConnection } from '@vitthas/contracts'
import {
  defaultSettingsMiddleware,
  generateText,
  type LanguageModel,
  type ModelMessage,
  Output,
  wrapLanguageModel,
} from 'ai'
import { z } from 'zod'

/** รวมเวลาที่ลองใหม่เมื่อผู้ให้บริการขัดข้อง โมเดลที่รันบน CPU ใช้เวลาเป็นนาที */
const ANSWER_TIMEOUT_MS = 10 * 60_000
/** นานที่สุดที่ reverse proxy ทั่วไปยอมให้รอ เซิร์ฟเวอร์ที่รันเองต้องมีเวลาโหลดโมเดลครั้งแรก */
const CHECK_TIMEOUT_MS = 50_000

// คำเตือนของ library ไม่ได้อยู่ในรูปแบบ log ของเรา
globalThis.AI_SDK_LOG_WARNINGS = false

/** Bun ตัดการเชื่อมต่อที่เงียบไป 5 นาที แต่โมเดลที่รันบน CPU คิดนานกว่านั้นได้ `ANSWER_TIMEOUT_MS` คุมแทน */
const patientFetch = ((input, init) => fetch(input, { ...init, timeout: false })) as typeof fetch

export function connectModel({ provider, model, apiKey, baseUrl }: AiConnection): LanguageModel {
  const key = apiKey ?? undefined
  switch (provider) {
    case 'anthropic':
      return wrapLanguageModel({
        model: createAnthropic({ apiKey: key })(model),
        middleware: defaultSettingsMiddleware({
          settings: {
            // API นี้บังคับให้กำหนดเพดานเสมอ และค่าเริ่มต้นของโมเดลที่ library ยังไม่รู้จักสั้นเกินไป
            maxOutputTokens: 16_000,
            // หลักฐานอาจมีคำอย่าง SQL injection ที่ตัวกรองปฏิเสธ คำขอนั้นส่งต่อให้โมเดลสำรอง
            providerOptions: { anthropic: { fallbacks: 'default' } },
          },
        }),
      })
    case 'openai':
      return createOpenAI({ apiKey: key })(model)
    case 'google':
      return createGoogle({ apiKey: key })(model)
    case 'compatible':
      return createOpenAICompatible({
        name: 'compatible',
        baseURL: baseUrl ?? '',
        apiKey: key,
        supportsStructuredOutputs: true,
        fetch: patientFetch,
      })(model)
  }
}

type Question<T> = {
  instructions: string
  messages: ModelMessage[]
  schema: z.ZodType<T>
  signal: AbortSignal | undefined
}

/** ได้คำตอบตาม schema เสมอ ถ้าไม่ได้จะ throw */
export const ask = <T>(model: LanguageModel, { instructions, messages, schema, signal }: Question<T>) =>
  generateText({
    model,
    instructions,
    messages,
    output: Output.object({ schema }),
    abortSignal: signal,
    timeout: ANSWER_TIMEOUT_MS,
  })

/** เรียกจริงหนึ่งครั้ง พิสูจน์พร้อมกันว่า key, ชื่อโมเดล และการตอบตาม schema ใช้ได้ */
export async function checkConnection(connection: AiConnection) {
  const { output } = await generateText({
    model: connectModel(connection),
    prompt: 'ตั้งค่า ready เป็น true',
    output: Output.object({ schema: z.object({ ready: z.boolean() }) }),
    timeout: CHECK_TIMEOUT_MS,
    maxRetries: 0,
  })
  return output.ready
}
