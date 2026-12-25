import { z } from 'zod'
import { AiSetting } from './ai-setting'
import { DeploySchema } from './deploy'
import { StackFrameSchema } from './trace'

export const IssueKindSchema = z.enum([
  /** Exceptions with the same fingerprint */
  'error',
  /** A route got slower after a deploy, with the deploy as suspect only when it happened at that moment */
  'latency_regression',
  /** A route failed more often after a deploy, with the same rule for the suspect */
  'error_rate_regression',
  /** The same query many times in one request */
  'repeated_query',
  /** Most of the time is spent waiting for an external service */
  'slow_dependency',
])
export type IssueKind = z.infer<typeof IssueKindSchema>

export const IssueStatusSchema = z.enum(['open', 'resolved', 'ignored'])
export type IssueStatus = z.infer<typeof IssueStatusSchema>

/** How many identical queries in one step count as repeated. The trace page and the detector use the same limit. */
export const REPEATED_QUERY_MIN = 5

/** The evidence id that explanations cite, such as E1 */
const EvidenceIdSchema = z.string().regex(/^E\d+$/)

/**
 * A fact measured by a detector. Stored as a snapshot, so it can still be read after telemetry expires.
 * The UI and the AI use the same set, so the AI can only cite what the user can open.
 */
export const EvidenceSchema = z.discriminatedUnion('type', [
  z.object({
    id: EvidenceIdSchema,
    type: z.literal('metric'),
    metric: z.enum(['p95', 'error_rate', 'layer_time']),
    label: z.string(),
    unit: z.enum(['ms', 'ratio']),
    before: z.number(),
    after: z.number(),
    sampleSize: z.object({ before: z.number(), after: z.number() }),
  }),
  z.object({ id: EvidenceIdSchema, type: z.literal('deployment'), deploy: DeploySchema }),
  z.object({
    id: EvidenceIdSchema,
    type: z.literal('span'),
    traceId: z.string(),
    spanId: z.string(),
    label: z.string(),
    durationMs: z.number(),
  }),
  z.object({
    id: EvidenceIdSchema,
    type: z.literal('repeated_query'),
    traceId: z.string(),
    statement: z.string(),
    count: z.number(),
    totalMs: z.number(),
  }),
  z.object({
    id: EvidenceIdSchema,
    type: z.literal('exception'),
    traceId: z.string(),
    fingerprint: z.string(),
    exceptionType: z.string(),
    message: z.string(),
    thrownIn: z.string(),
    count: z.number(),
    /** Places in the app's code, starting where it failed. Empty when the app sent no stack trace. */
    stack: z.array(StackFrameSchema),
  }),
  z.object({
    id: EvidenceIdSchema,
    type: z.literal('dependency'),
    /** What it waits for, such as a host name */
    target: z.string(),
    /** Median time that one request spends waiting */
    typicalMs: z.number(),
    /** Share of the whole request spent waiting */
    share: z.number(),
    /** Median in a normal period. Null means it was this slow for the whole period. */
    usualMs: z.number().nullable(),
    sampleSize: z.number(),
  }),
])
export type Evidence = z.infer<typeof EvidenceSchema>

/** One statement with the evidence that supports it */
const CitedSchema = z.object({ text: z.string(), evidence: z.array(EvidenceIdSchema).min(1) })
export type Cited = z.infer<typeof CitedSchema>

/** The AI explanation. Every conclusion must cite evidence. What the evidence cannot tell goes in `unknowns`. */
export const ExplanationSchema = z.object({
  summary: CitedSchema,
  claims: z.array(CitedSchema).min(1),
  nextSteps: z.array(CitedSchema),
  unknowns: z.array(z.string()),
})
export type Explanation = z.infer<typeof ExplanationSchema>

export const ExplanationStatusSchema = z.enum(['pending', 'ready', 'failed'])

export const IssueExplanationSchema = z.object({
  model: z.string(),
  /** The evidence the AI saw. A new issue's evidence can still change, so ids in `content` refer only to this set. */
  evidence: z.array(EvidenceSchema),
  content: ExplanationSchema,
  createdAt: z.number(),
  /** Evidence about something else was found after the AI explained it */
  outdated: z.boolean(),
})
export type IssueExplanation = z.infer<typeof IssueExplanationSchema>

export const ExplanationStateSchema = z.object({
  /** The AI that receives the evidence when the user asks. Null means the admin has not connected one yet. */
  ai: AiSetting.schema.pick({ provider: true, model: true }).nullable(),
  /** The latest one that passed the check against the evidence */
  explanation: IssueExplanationSchema.nullable(),
  /** A request newer than `explanation` that is waiting or has failed. The old one stays readable meanwhile. */
  attempt: z
    .object({
      status: ExplanationStatusSchema.exclude(['ready']),
      model: z.string(),
      error: z.string().nullable(),
      createdAt: z.number(),
    })
    .nullable(),
})
export type ExplanationState = z.infer<typeof ExplanationStateSchema>

export const IssueSchema = z.object({
  id: z.string(),
  kind: IssueKindSchema,
  fingerprint: z.string(),
  title: z.string(),
  status: IssueStatusSchema,
  service: z.string(),
  routeId: z.string().nullable(),
  evidence: z.array(EvidenceSchema),
  suspectDeploy: DeploySchema.nullable(),
  firstSeen: z.number(),
  lastSeen: z.number(),
  /** When it happened again after being resolved */
  reopenedAt: z.number().nullable(),
})
export type Issue = z.infer<typeof IssueSchema>

export const UpdateIssueStatusInputSchema = z.object({ status: IssueStatusSchema })
