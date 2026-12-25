import type { AiProvider } from '@vitthas/contracts'

type Provider = {
  label: string
  /** Name used to say where the evidence is sent */
  recipient: string
  /** The suggested model. Users can pick another one from the same provider. */
  model: string
  baseUrl: string
  /** Page for creating an API key */
  keyPage?: string
}

export const AI_PROVIDERS: Record<AiProvider, Provider> = {
  anthropic: {
    label: 'Claude',
    recipient: 'Anthropic',
    model: 'claude-opus-5-6',
    baseUrl: '',
    keyPage: 'https://platform.claude.com/settings/keys',
  },
  openai: {
    label: 'OpenAI',
    recipient: 'OpenAI',
    model: 'gpt-6.2-sol',
    baseUrl: '',
    keyPage: 'https://platform.openai.com/api-keys',
  },
  google: {
    label: 'Gemini',
    recipient: 'Google',
    model: 'gemini-3.8-flash',
    baseUrl: '',
    keyPage: 'https://aistudio.google.com/apikey',
  },
  compatible: {
    label: 'Self-hosted model',
    recipient: 'your AI server',
    model: '',
    // Address of Ollama running on the same machine as Docker Compose
    baseUrl: 'http://host.docker.internal:11434/v1',
  },
}
