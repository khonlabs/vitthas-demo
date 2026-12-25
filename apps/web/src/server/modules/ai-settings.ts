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

/** Each organization connects its own AI provider and pays for it. Everything else works without one. */
export const aiSettings = (context: Context) =>
  new Elysia({ name: 'ai-settings', prefix: '/organizations/:organization/ai' })
    .use(guards(context))
    .get('/', { organization: 'owner', response: AiSettingStateSchema }, async ({ organizationId }) => {
      const saved = await context.settings.of(organizationId).read(AiSetting)
      return { connected: saved && viewOf(saved) }
    })
    // Calls the provider before saving, so the owner learns right away which value is wrong instead of a teammate later.
    .put(
      '/',
      { organization: 'owner', body: SaveAiSettingInputSchema, response: AiSettingViewSchema },
      async ({ organizationId, body }) => {
        const store = context.settings.of(organizationId)
        const connection = connectionFrom(body, await store.read(AiSetting))
        await checkConnection(connection).catch((error) => {
          throw new AiConnectionError(failureMessage(error) ?? "Couldn't connect to the AI. Try again.")
        })
        await store.save(AiSetting, connection)
        return viewOf(connection)
      },
    )
    .delete('/', { organization: 'owner' }, async ({ organizationId, status }) => {
      await context.settings.of(organizationId).remove(AiSetting)
      return status(204)
    })
