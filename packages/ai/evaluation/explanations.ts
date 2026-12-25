/**
 * Measures how much AI explanations invent and how much of it the check catches. Prints Markdown tables.
 *
 *   bun run eval:explanations                                    use the saved answers, no key needed
 *   AI_API_KEY=... bun run eval:explanations --ask               ask Claude about issues without an answer and save
 *   ... --ask --provider google --model gemini-3.8-flash         ask another provider
 *   ... --ask --provider compatible --model qwen3:8b --base-url http://localhost:11434/v1
 *
 * After changing `prompt.ts`, delete the files in `answers` before asking again.
 */
import { parseArgs } from 'node:util'
import { AiProviderSchema } from '@vitthas/contracts'
import { recordAnswers } from './ask'
import { ISSUES, type Recording, recordings } from './corpus'
import { answeredIn, CHECKS, caughtBy, FABRICATIONS, fabricate } from './score'

const { values } = parseArgs({
  options: {
    ask: { type: 'boolean', default: false },
    provider: { type: 'string', default: 'anthropic' },
    model: { type: 'string', default: 'claude-opus-5-6' },
    'base-url': { type: 'string' },
  },
})

if (values.ask)
  await recordAnswers({
    provider: AiProviderSchema.parse(values.provider),
    model: values.model,
    apiKey: process.env.AI_API_KEY ?? null,
    baseUrl: values['base-url'] ?? null,
  })

const percent = (part: number, whole: number) => `${((part / whole) * 100).toFixed(1)}%`
const average = (numbers: number[]) => numbers.reduce((sum, value) => sum + value, 0) / numbers.length

function modelRow(recording: Recording) {
  const answered = answeredIn(recording)
  const answers = recording.answers.filter((answer) => answer !== null)
  const statements = answered.reduce(
    (sum, { content }) =>
      sum + 1 + content.claims.length + content.nextSteps.length + content.unknowns.length,
    0,
  )
  const rejected = answered.flatMap(({ review }) => review.problems).length
  const again = answered.filter(({ review }) => !review.supported).length
  const tokens = [average(answers.map((a) => a.inputTokens)), average(answers.map((a) => a.outputTokens))]
  return `| ${[
    recording.model,
    `${answered.length}/${ISSUES.length}`,
    statements,
    `${rejected} (${percent(rejected, statements)})`,
    again,
    tokens.map(Math.round).join(' / '),
    `${average(answers.map((a) => a.tookMs / 1000)).toFixed(0)} s`,
  ].join(' | ')} |`
}

const recorded = recordings()

console.log('First answers of each model, before the check\n')
console.log(
  '| Model | Issues answered | Statements | Dropped | Asked again | Tokens in / out | Average time |',
)
console.log('| --- | --- | --- | --- | --- | --- | --- |')
for (const recording of recorded) console.log(modelRow(recording))

console.log('\nCorrect statements changed to be wrong in one place, and the share each method catches\n')
console.log(`| Invented | Cases | ${Object.keys(CHECKS).join(' | ')} |`)
console.log(`| --- | --- |${' --- |'.repeat(Object.keys(CHECKS).length)}`)
for (const kind of Object.keys(FABRICATIONS)) {
  const cases = fabricate(recorded, kind)
  const caught = Object.values(CHECKS).map((check) => percent(caughtBy(check, cases), cases.length))
  console.log(`| ${[kind, cases.length, ...caught].join(' | ')} |`)
}

console.log('\nDropped statements and why, to check by eye\n')
for (const recording of recorded)
  for (const { title, review } of answeredIn(recording))
    for (const problem of review.problems) console.log(`- ${recording.model} | ${title}\n  ${problem}`)
