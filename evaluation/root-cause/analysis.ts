import { type Estimate, estimate, mean, median, wilcoxon } from '../lib/statistics'
import { TIME_LIMIT_MS, type Tool } from './plan'
import { type Answer, isCorrect, type Session } from './session'

/** A wrong or missing answer counts as the full time limit. Otherwise quick guesses would look fast. */
const effectiveMs = (answer: Answer) => (isCorrect(answer) ? answer.durationMs : TIME_LIMIT_MS)

const answersOf = (sessions: Session[], tool: Tool) =>
  sessions.flatMap(({ answers }) => answers.filter((answer) => answer.tool === tool))

/** Geometric mean of one participant. Solving times are skewed, and a plain mean would follow the longest task. */
const typicalMs = (session: Session, tool: Tool) =>
  Math.exp(mean(answersOf([session], tool).map((answer) => Math.log(effectiveMs(answer)))))

const summaryOf = (answers: Answer[]) => ({
  answers: answers.length,
  correct: answers.filter(isCorrect).length,
  medianMs: median(answers.map(effectiveMs)),
  ease: mean(answers.map(({ ease }) => ease)),
  confidence: mean(answers.map(({ confidence }) => confidence)),
})

export type Analysis = {
  participants: { participant: number; typicalMs: Record<Tool, number> }[]
  tools: Record<Tool, ReturnType<typeof summaryOf>>
  /** Time with Vitthas divided by time with logs. Below 1 means faster. */
  timeRatio: Estimate
  p: number
  preferVitthas: number
  byIncident: { incident: string; tools: Record<Tool, ReturnType<typeof summaryOf> | null> }[]
}

/** Compares each participant with themselves, so differences in skill do not mix with the effect of the tool. */
export function analyze(sessions: Session[]): Analysis {
  const participants = sessions.map((session) => ({
    participant: session.participant,
    typicalMs: { log: typicalMs(session, 'log'), vitthas: typicalMs(session, 'vitthas') },
  }))
  const differences = participants.map(({ typicalMs: { log, vitthas } }) => Math.log(vitthas / log))
  const { mean: center, low, high } = estimate(differences)
  const incidents = [...new Set(sessions.flatMap(({ answers }) => answers.map(({ incident }) => incident)))]
  const ofIncident = (incident: string, tool: Tool) => {
    const answers = answersOf(sessions, tool).filter((answer) => answer.incident === incident)
    return answers.length > 0 ? summaryOf(answers) : null
  }
  return {
    participants,
    tools: { log: summaryOf(answersOf(sessions, 'log')), vitthas: summaryOf(answersOf(sessions, 'vitthas')) },
    timeRatio: { mean: Math.exp(center), low: Math.exp(low), high: Math.exp(high) },
    p: wilcoxon(differences),
    preferVitthas: sessions.filter(({ preferred }) => preferred === 'vitthas').length,
    byIncident: incidents.toSorted().map((incident) => ({
      incident,
      tools: { log: ofIncident(incident, 'log'), vitthas: ofIncident(incident, 'vitthas') },
    })),
  }
}
