import { z } from 'zod'

export const AiProviderSchema = z.enum([
  'anthropic',
  'openai',
  'google',
  /** Any server with an OpenAI-style API, such as Ollama on the same machine */
  'compatible',
])
export type AiProvider = z.infer<typeof AiProviderSchema>

/** The AI provider an organization connected with its own key. Stored through `settings.of(organizationId)`, which encrypts all of it. */
export const AiSetting = {
  scope: 'organization',
  key: 'ai',
  schema: z.object({
    provider: AiProviderSchema,
    model: z.string(),
    /** Null only for `compatible`, because a self-hosted server often needs no key */
    apiKey: z.string().nullable(),
    /** Only for `compatible` */
    baseUrl: z.string().nullable(),
  }),
} as const
export type AiConnection = z.infer<typeof AiSetting.schema>

/** What the settings page sees. The API key never leaves the server once saved. */
export const AiSettingViewSchema = AiSetting.schema.omit({ apiKey: true }).extend({ hasApiKey: z.boolean() })
export type AiSettingView = z.infer<typeof AiSettingViewSchema>

/** Null means not connected. Wrapped in an object because the API sends a bare null as empty text. */
export const AiSettingStateSchema = z.object({ connected: AiSettingViewSchema.nullable() })

export const SaveAiSettingInputSchema = z
  .object({
    provider: AiProviderSchema,
    model: z.string().trim().min(1, 'Enter a model name').max(200),
    /** Leave empty to keep the current key */
    apiKey: z.string().trim().max(500),
    baseUrl: z.string().trim().max(500),
  })
  .refine(
    ({ provider, baseUrl }) =>
      provider !== 'compatible' || z.url({ protocol: /^https?$/ }).safeParse(baseUrl).success,
    { path: ['baseUrl'], error: 'Enter the full address, such as http://localhost:11434/v1' },
  )
export type SaveAiSettingInput = z.infer<typeof SaveAiSettingInputSchema>
