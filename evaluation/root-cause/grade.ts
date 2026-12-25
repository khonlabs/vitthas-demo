/**
 * Compares the explained causes with the answer key, in random order and without the participant or tool, to avoid bias.
 *
 *   bun run study:grade
 */
import { INCIDENTS } from '../incidents/incidents'
import { shuffled } from '../lib/statistics'
import { askYesNo, closeTerminal } from './ask'
import { readSessions, saveSession } from './session'

const sessions = await readSessions()
const ungraded = sessions.flatMap((session) =>
  session.answers.filter((answer) => answer.causeCorrect === null).map((answer) => ({ session, answer })),
)
console.log(`${ungraded.length} answers left`)
for (const { session, answer } of shuffled(ungraded)) {
  const { cause } = INCIDENTS.find(({ id }) => id === answer.incident)!
  console.log(`\nAnswer key: ${cause}\nAnswer: ${answer.cause || '(none)'}`)
  answer.causeCorrect = await askYesNo('Does it name the same cause?')
  await saveSession(session)
}
closeTerminal()
