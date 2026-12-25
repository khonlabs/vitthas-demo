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

/** The saved key is reused only for the same destination, so one provider's key is never sent to another */
function connectionFrom(input: SaveAiSettingInput, saved: AiConnection | null): AiConnection {
  const { provider, model } = input
  const baseUrl = provider === 'compatible' ? input.baseUrl : null
  const savedKey = saved?.provider === provider && saved.baseUrl === baseUrl ? saved.apiKey : null
  const apiKey = input.apiKey || savedKey
  if (!apiKey && provider !== 'compatible') throw new AiConnectionError('Enter an API key for this provider.')
  return { provider, model, apiKey, baseUrl }
}

/** The AI provider for the whole system. Everything else works without it. */
export const aiSettings = (context: Context) =>
  new Elysia({ name: 'ai-settings', prefix: '/settings/ai' })
    .use(guards(context))
    .get('/', { admin: true, response: AiSettingStateSchema }, async () => {
      const saved = await context.settings.read(AiSetting)
      return { connected: saved && viewOf(saved) }
    })
    // Make a real call before saving, so the admin learns what is wrong now and not when a teammate asks for an explanation
    .put(
      '/',
      { admin: true, body: SaveAiSettingInputSchema, response: AiSettingViewSchema },
      async ({ body }) => {
        const connection = connectionFrom(body, await context.settings.read(AiSetting))
        await checkConnection(connection).catch((error) => {
          throw new AiConnectionError(failureMessage(error) ?? "Couldn't connect to the AI. Try again.")
        })
        await context.settings.save(AiSetting, connection)
        return viewOf(connection)
      },
    )
    .delete('/', { admin: true }, async ({ status }) => {
      await context.settings.remove(AiSetting)
      return status(204)
    })
