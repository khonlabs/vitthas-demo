import { checkConnection, failureMessage } from '@vitthas/ai'
import {
  type AiConnection,
  AiSetting,
  AiSettingStateSchema,
  AiSettingViewSchema,
  type SaveAiSettingInput,
  SaveAiSettingInputSchema,
} from '@vitthas/contracts'
import { Elysia } from 'elysia'
import type { Context } from '../context'
import { AiConnectionError } from '../errors'
import { guards } from '../guards'

const viewOf = ({ apiKey, ...rest }: AiConnection) => ({ ...rest, hasApiKey: apiKey !== null })

/** key เดิมใช้ต่อได้เฉพาะกับปลายทางเดิม key ของผู้ให้บริการหนึ่งจึงไม่ถูกส่งไปให้อีกที่ */
function connectionFrom(input: SaveAiSettingInput, saved: AiConnection | null): AiConnection {
  const { provider, model } = input
  const baseUrl = provider === 'compatible' ? input.baseUrl : null
  const savedKey = saved?.provider === provider && saved.baseUrl === baseUrl ? saved.apiKey : null
  const apiKey = input.apiKey || savedKey
  if (!apiKey && provider !== 'compatible') throw new AiConnectionError('ใส่ API key ของผู้ให้บริการนี้')
  return { provider, model, apiKey, baseUrl }
}

/** ผู้ให้บริการ AI ของทั้งระบบ ไม่ตั้งก็ใช้ส่วนอื่นได้ครบ */
export const aiSettings = (context: Context) =>
  new Elysia({ name: 'ai-settings', prefix: '/settings/ai' })
    .use(guards(context))
    .get('/', { admin: true, response: AiSettingStateSchema }, async () => {
      const saved = await context.settings.read(AiSetting)
      return { connected: saved && viewOf(saved) }
    })
    // ลองเรียกจริงก่อนบันทึก ผู้ดูแลจึงรู้ทันทีว่าค่าไหนผิด ไม่ใช่ตอนที่คนในทีมกดขอคำอธิบาย
    .put(
      '/',
      { admin: true, body: SaveAiSettingInputSchema, response: AiSettingViewSchema },
      async ({ body }) => {
        const connection = connectionFrom(body, await context.settings.read(AiSetting))
        await checkConnection(connection).catch((error) => {
          throw new AiConnectionError(failureMessage(error) ?? 'เชื่อมต่อ AI ไม่สำเร็จ ลองใหม่อีกครั้ง')
        })
        await context.settings.save(AiSetting, connection)
        return viewOf(connection)
      },
    )
    .delete('/', { admin: true }, async ({ status }) => {
      await context.settings.remove(AiSetting)
      return status(204)
    })
