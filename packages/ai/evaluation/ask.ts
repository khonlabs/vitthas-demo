import type { AiConnection } from '@vitthas/contracts'
import { factsOf } from '../src/facts'
import { ask, connectModel } from '../src/model'
import { answerSchema, INSTRUCTIONS, questionOf } from '../src/prompt'
import { ISSUES, recordingOf, saveRecording } from './corpus'

/**
 * Asks once and does not fix the answer, to show how often the model invents things before the check.
 * Only asks about issues without an answer, so it can be stopped and continued.
 */
export async function recordAnswers(connection: AiConnection) {
  const model = connectModel(connection)
  const recording = recordingOf(connection.model)
  // A self-hosted server answers one at a time
  const atOnce = connection.provider === 'compatible' ? 1 : 4
  const waiting = [...ISSUES.entries()].filter(([index]) => !recording.answers[index]).values()

  async function work() {
    for (const [index, issue] of waiting) {
      const label = `${index + 1}/${ISSUES.length} ${issue.title}`
      const startedAt = performance.now()
      try {
        const { output, usage } = await ask(model, {
          instructions: INSTRUCTIONS,
          messages: [{ role: 'user', content: questionOf(factsOf(issue)) }],
          schema: answerSchema(issue.evidence),
          signal: undefined,
        })
        const tookMs = Math.round(performance.now() - startedAt)
        const { inputTokens = 0, outputTokens = 0 } = usage
        recording.answers[index] = { content: output, inputTokens, outputTokens, tookMs }
        saveRecording(recording)
        console.error(`${label} took ${Math.round(tookMs / 1000)} s`)
      } catch (error) {
        console.error(`${label} failed`, error)
      }
    }
  }
  await Promise.all(Array.from({ length: atOnce }, work))
}
