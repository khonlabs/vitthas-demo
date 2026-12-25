import type { AiProvider } from '@vitthas/contracts'

type Provider = {
  label: string
  /** ชื่อที่ใช้บอกว่าหลักฐานถูกส่งไปที่ไหน */
  recipient: string
  /** โมเดลที่แนะนำ ผู้ใช้เปลี่ยนเป็นรุ่นอื่นของผู้ให้บริการเดียวกันได้ */
  model: string
  baseUrl: string
  /** หน้าที่สร้าง API key */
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
    label: 'โมเดลที่รันเอง',
    recipient: 'เซิร์ฟเวอร์ AI ของคุณ',
    model: '',
    // ค่าของ Ollama ที่รันบนเครื่องเดียวกับ Docker Compose
    baseUrl: 'http://host.docker.internal:11434/v1',
  },
}
