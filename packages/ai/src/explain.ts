import type { Explanation } from '@vitthas/contracts'
import type { LanguageModel, ModelMessage } from 'ai'
import { factsOf, type Subject } from './facts'
import { UngroundedError } from './failure'
import { ask } from './model'
import { answerSchema, correctionOf, INSTRUCTIONS, questionOf } from './prompt'
import { review } from './review'

/** The second attempt tells the AI what failed and why. Failing again means weak evidence or the wrong model. */
const ATTEMPTS = 2

export type Explained = {
  content: Explanation
  inputTokens: number
  outputTokens: number
  /** Statements the AI wrote that were dropped or sent back because the evidence does not support them */
  problems: string[]
}

/** Asks the AI to explain from the evidence, then returns only the statements that pass the check */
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
