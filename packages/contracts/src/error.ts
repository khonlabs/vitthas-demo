import { z } from 'zod'
import { LayerSchema } from './common'
import { DeploySchema } from './deploy'
import { IssueStatusSchema } from './issue'
import { StackFrameSchema, TraceSummarySchema } from './trace'

/** Errors with the same fingerprint. The status comes from the issue whose kind is `error`. */
export const ErrorGroupSchema = z.object({
  fingerprint: z.string(),
  type: z.string(),
  message: z.string(),
  service: z.string(),
  layer: LayerSchema,
  native: z.string(),
  thrownIn: z.string(),
  routeId: z.string(),
  method: z.string(),
  path: z.string(),
  /** Count in the last 24 hours */
  count: z.number(),
  firstSeen: z.number(),
  lastSeen: z.number(),
  trend: z.array(z.number()),
  status: IssueStatusSchema,
  /** When it happened again after being resolved */
  reopenedAt: z.number().nullable(),
  suspectDeploy: DeploySchema.nullable(),
})
export type ErrorGroup = z.infer<typeof ErrorGroupSchema>

/** What decides whether two errors are the same issue, besides the service name */
export const GroupingSchema = z.object({
  type: z.string(),
  /** The message with one-off values replaced. Null when the message is all data and cannot tell errors apart. */
  message: z.string().nullable(),
  /** The app function that failed, followed by its caller when it failed in shared code */
  place: z.array(z.string()),
  /** Used instead when the failing code has no function name */
  route: z.string().nullable(),
})
export type Grouping = z.infer<typeof GroupingSchema>

export const ErrorDetailSchema = z.object({
  group: ErrorGroupSchema,
  /** Null for the first few seconds, before the worker has saved it as an issue */
  issueId: z.string().nullable(),
  stack: z.array(StackFrameSchema),
  /** Different raw messages that were merged into this group */
  rawMessages: z.array(z.string()),
  grouping: GroupingSchema,
  buckets: z.array(z.object({ ts: z.number(), count: z.number() })),
  bucketMs: z.number(),
  traces: z.array(TraceSummarySchema),
})
export type ErrorDetail = z.infer<typeof ErrorDetailSchema>
