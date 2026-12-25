import { mkdir, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'

const DIRECTORY = join(import.meta.dir, 'sessions')

const RatingSchema = z.int().min(1).max(7)

const AnswerSchema = z.object({
  incident: z.string(),
  tool: z.enum(['log', 'vitthas']),
  /** From seeing the symptom until saying they are ready to answer. */
  durationMs: z.number(),
  timedOut: z.boolean(),
  serviceCorrect: z.boolean(),
  deployCorrect: z.boolean(),
  cause: z.string(),
  /** null means not graded yet. */
  causeCorrect: z.boolean().nullable(),
  /** 1 very hard to 7 very easy. */
  ease: RatingSchema,
  /** 1 a guess to 7 very sure. */
  confidence: RatingSchema,
})
export type Answer = z.infer<typeof AnswerSchema>

/** One file per participant, with a number instead of a name, so it holds nothing that identifies them. */
const SessionSchema = z.object({
  participant: z.int().min(1),
  startedAt: z.string(),
  /** Years of backend work and whether they have used a tracing tool, to describe the sample. */
  backendYears: z.number(),
  usedTracing: z.boolean(),
  answers: z.array(AnswerSchema),
  preferred: z.enum(['log', 'vitthas']),
  comment: z.string(),
})
export type Session = z.infer<typeof SessionSchema>

const fileOf = (participant: number) =>
  Bun.file(join(DIRECTORY, `P${String(participant).padStart(2, '0')}.json`))

export const hasSession = (participant: number) => fileOf(participant).exists()

export async function saveSession(session: Session) {
  await mkdir(DIRECTORY, { recursive: true })
  await fileOf(session.participant).write(`${JSON.stringify(SessionSchema.parse(session), null, 2)}\n`)
}

export async function readSessions(): Promise<Session[]> {
  const files = await readdir(DIRECTORY).catch(() => [])
  return Promise.all(
    files
      .filter((file) => file.endsWith('.json'))
      .toSorted()
      .map(async (file) => SessionSchema.parse(await Bun.file(join(DIRECTORY, file)).json())),
  )
}

/** Correct means the service, the deploy and the cause are all right. */
export const isCorrect = (answer: Answer) =>
  !answer.timedOut && answer.serviceCorrect && answer.deployCorrect && answer.causeCorrect === true
