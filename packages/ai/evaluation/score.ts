import type { Cited, Explanation } from '@vitthas/contracts'
import { type Facts, factsOf } from '../src/facts'
import { type Review, review } from '../src/review'
import { ISSUES, type Recording } from './corpus'

/** One way of checking. Returns true when the statement passes. */
type Check = (statement: Cited, facts: Facts) => boolean

/** What forcing the answer format alone gives, which is the common approach */
const citesExistingEvidence: Check = ({ evidence: cited }, { evidence }) =>
  cited.length > 0 && cited.every((id) => evidence.some((item) => item.id === id))

const isGrounded: Check = (statement, facts) =>
  review({ summary: statement, claims: [statement], nextSteps: [], unknowns: [] }, facts).supported !== null

export const CHECKS: Record<string, Check> = {
  'Cited evidence exists': citesExistingEvidence,
  '**Vitthas**': isGrounded,
}

const FACTS = ISSUES.map(factsOf)
const textOf = ({ headline, evidence }: Facts) => [headline, ...evidence.map(({ fact }) => fact)].join('\n')

const VERSION = /v\d+\.\d+\.\d+/g
const FILE = /[\w-]+(?:[/.][\w-]+)*\.(?:ts|php|go|java|yml)\b/g
const MEASURED = /\d+(?:\.\d+)?(?=\s*(?:ms|s|%|times?|requests?|percentage points)(?![a-z]))/g

/** The same kind of name from another issue. It looks real but is not in this issue's evidence. */
const nameFromElsewhere = (pattern: RegExp, facts: Facts) =>
  FACTS.flatMap((other) => textOf(other).match(pattern) ?? []).find((name) => !textOf(facts).includes(name))

const replaceEach = (statement: Cited, pattern: RegExp, change: (found: string) => string | undefined) =>
  [...statement.text.matchAll(pattern)].flatMap(({ 0: found, index }) => {
    const changed = change(found)
    if (changed === undefined) return []
    const text = statement.text.slice(0, index) + changed + statement.text.slice(index + found.length)
    return [{ ...statement, text }]
  })

/** Makes a correct statement wrong in one place, the way an AI invents things */
export const FABRICATIONS: Record<string, (statement: Cited, facts: Facts) => Cited[]> = {
  'a number off by half': (statement) =>
    replaceEach(statement, MEASURED, (number) => {
      const decimals = number.split('.')[1]?.length ?? 0
      return Number(number) === 0 ? undefined : (Number(number) * 1.5 + 10 ** -decimals).toFixed(decimals)
    }),
  'seconds instead of milliseconds': (statement) => replaceEach(statement, /(?<=\d )ms\b/g, () => 's'),
  'a version that is not in the evidence': (statement, facts) =>
    replaceEach(statement, VERSION, () => nameFromElsewhere(VERSION, facts)),
  'a file that is not in the evidence': (statement, facts) =>
    replaceEach(statement, FILE, () => nameFromElsewhere(FILE, facts)),
  'the wrong piece of evidence': (statement, { evidence }) =>
    evidence
      .filter(({ id }) => !statement.evidence.includes(id))
      .map(({ id }) => ({ ...statement, evidence: [id] })),
  'evidence that does not exist': (statement) => [{ ...statement, evidence: ['E99'] }],
}

const statementsOf = ({ summary, claims }: Explanation) => [summary, ...claims]

type Answered = { title: string; content: Explanation; facts: Facts; review: Review }

export const answeredIn = ({ answers }: Recording): Answered[] =>
  answers.flatMap((answer, index) => {
    if (!answer) return []
    const facts = FACTS[index]!
    return [{ title: facts.headline, content: answer.content, facts, review: review(answer.content, facts) }]
  })

/** Every statement that is already correct, for `FABRICATIONS` to change */
export function fabricate(recordings: Recording[], kind: string) {
  const change = FABRICATIONS[kind]!
  return recordings.flatMap(answeredIn).flatMap(({ content, facts }) =>
    statementsOf(content)
      .filter((statement) => isGrounded(statement, facts))
      .flatMap((statement) => change(statement, facts).map((fabricated) => ({ fabricated, facts }))),
  )
}

/** How many of the fabricated statements this check catches */
export const caughtBy = (check: Check, cases: ReturnType<typeof fabricate>) =>
  cases.filter(({ fabricated, facts }) => !check(fabricated, facts)).length
