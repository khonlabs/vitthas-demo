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

/** Includes retries when the provider is down. A model on a CPU takes minutes. */
const ANSWER_TIMEOUT_MS = 10 * 60_000
/** The longest a typical reverse proxy waits. A self-hosted server needs time to load the model at first. */
const CHECK_TIMEOUT_MS = 50_000

// The library's warnings do not follow our log format
globalThis.AI_SDK_LOG_WARNINGS = false

/** Bun closes a connection after 5 silent minutes, but a model on a CPU can think longer. `ANSWER_TIMEOUT_MS` is the limit instead. */
const patientFetch = ((input, init) => fetch(input, { ...init, timeout: false })) as typeof fetch

export function connectModel({ provider, model, apiKey, baseUrl }: AiConnection): LanguageModel {
  const key = apiKey ?? undefined
  switch (provider) {
    case 'anthropic':
      return wrapLanguageModel({
        model: createAnthropic({ apiKey: key })(model),
        middleware: defaultSettingsMiddleware({
          settings: {
            // This API always needs a limit, and the default for models the library does not know is too short
            maxOutputTokens: 16_000,
            // Evidence can contain words such as SQL injection that a filter refuses. Those go to a fallback model.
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

/** Always returns an answer that matches the schema, or throws */
export const ask = <T>(model: LanguageModel, { instructions, messages, schema, signal }: Question<T>) =>
  generateText({
    model,
    instructions,
    messages,
    output: Output.object({ schema }),
    abortSignal: signal,
    timeout: ANSWER_TIMEOUT_MS,
  })

/** One real call that proves the key, the model name and schema answers all work */
export async function checkConnection(connection: AiConnection) {
  const { output } = await generateText({
    model: connectModel(connection),
    prompt: 'Set ready to true',
    output: Output.object({ schema: z.object({ ready: z.boolean() }) }),
    timeout: CHECK_TIMEOUT_MS,
    maxRetries: 0,
  })
  return output.ready
}
