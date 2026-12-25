import type { Cited, Explanation } from '@vitthas/contracts'
import type { Facts } from './facts'
import { inventedIn } from './grounding'

export type Review = {
  /** Only the statements the evidence supports. Null when too little is left to be an explanation. */
  supported: Explanation | null
  /** Why each statement failed, used to tell the AI what to fix */
  problems: string[]
}

/** Checks each statement against the evidence it cites. Statements that fail never reach the user. */
export function review(explanation: Explanation, { headline, evidence }: Facts): Review {
  const factOf = new Map(evidence.map(({ id, fact }) => [id, fact]))
  const problems: string[] = []

  const reject = (text: string, reason: string) => {
    problems.push(`"${text}" ${reason}`)
    return false
  }
  const isGrounded = (text: string, facts: string[], names: 'all' | 'places') => {
    const invented = inventedIn(text, [headline, ...facts].join('\n'), { names })
    return invented.length === 0 || reject(text, `is not in the cited evidence: ${invented.join(', ')}`)
  }
  const isSupported =
    (names: 'all' | 'places') =>
    ({ text, evidence: cited }: Cited) => {
      const missing = cited.filter((id) => !factOf.has(id))
      if (cited.length === 0) return reject(text, 'cites no evidence')
      if (missing.length > 0) return reject(text, `cites evidence that does not exist: ${missing.join(', ')}`)
      return isGrounded(
        text,
        cited.map((id) => factOf.get(id)!),
        names,
      )
    }

  const summary = isSupported('all')(explanation.summary)
  const claims = explanation.claims.filter(isSupported('all'))
  const nextSteps = explanation.nextSteps.filter(isSupported('places'))
  const unknowns = explanation.unknowns.filter((text) => isGrounded(text, [...factOf.values()], 'all'))
  return {
    supported:
      summary && claims.length > 0 ? { summary: explanation.summary, claims, nextSteps, unknowns } : null,
    problems,
  }
}
