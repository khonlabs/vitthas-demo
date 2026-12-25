import { createInterface } from 'node:readline/promises'

const terminal = createInterface({ input: process.stdin, output: process.stdout })

/** Returns null when time runs out. */
export async function ask(question: string, limitMs?: number) {
  if (limitMs === undefined) return (await terminal.question(question)).trim()
  try {
    return (await terminal.question(question, { signal: AbortSignal.timeout(limitMs) })).trim()
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return null
    throw error
  }
}

const askUntil = async <T>(question: string, parse: (answer: string) => T | undefined): Promise<T> => {
  for (;;) {
    const parsed = parse((await ask(question)) ?? '')
    if (parsed !== undefined) return parsed
  }
}

export const askNumber = (question: string, min: number, max: number) =>
  askUntil(`${question} (${min}-${max}): `, (answer) => {
    const value = Number(answer)
    return answer !== '' && value >= min && value <= max ? value : undefined
  })

export const askYesNo = (question: string) =>
  askUntil(`${question} (y/n): `, (answer) => (/^[yn]$/i.test(answer) ? /^y$/i.test(answer) : undefined))

export async function choose<T>(question: string, choices: { label: string; value: T }[]) {
  console.log(`\n${question}`)
  choices.forEach(({ label }, i) => {
    console.log(`  ${i + 1}. ${label}`)
  })
  return choices[(await askNumber('Choose', 1, choices.length)) - 1]!.value
}

export const closeTerminal = () => terminal.close()
