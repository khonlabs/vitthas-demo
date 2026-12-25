import type { Explanation } from '@vitthas/contracts'
import type { LanguageModel, ModelMessage } from 'ai'
import { factsOf, type Subject } from './facts'
import { UngroundedError } from './failure'
import { ask } from './model'
import { answerSchema, correctionOf, INSTRUCTIONS, questionOf } from './prompt'
import { review } from './review'

/** ครั้งที่สองบอก AI ว่าข้อไหนไม่ผ่านเพราะอะไร ถ้ายังไม่ได้แปลว่าหลักฐานไม่พอหรือโมเดลไม่เหมาะ */
const ATTEMPTS = 2

export type Explained = {
  content: Explanation
  inputTokens: number
  outputTokens: number
  /** ข้อที่ AI เขียนแต่ถูกตัดออกหรือต้องตอบใหม่เพราะหลักฐานไม่รองรับ */
  problems: string[]
}

/** ให้ AI อธิบายจากหลักฐาน แล้วคืนเฉพาะข้อที่ตรวจกับหลักฐานผ่าน */
export async function explain(
  model: LanguageModel,
  subject: Subject,
  { signal }: { signal?: AbortSignal } = {},
): Promise<Explained> {
  const facts = factsOf(subject)
  const schema = answerSchema(subject.evidence)
  const messages: ModelMessage[] = [{ role: 'user', content: questionOf(facts) }]
  const problems: string[] = []
  let inputTokens = 0
  let outputTokens = 0

  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const answer = await ask(model, { instructions: INSTRUCTIONS, messages, schema, signal })
    inputTokens += answer.usage.inputTokens ?? 0
    outputTokens += answer.usage.outputTokens ?? 0
    const result = review(answer.output, facts)
    problems.push(...result.problems)
    if (result.supported) return { content: result.supported, inputTokens, outputTokens, problems }
    messages.push(...answer.responseMessages, { role: 'user', content: correctionOf(result.problems) })
  }
  throw new UngroundedError(problems)
}
