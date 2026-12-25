import { IssueStatusSchema, type Range, RangeSchema, RequestStatusSchema } from '@vitthas/contracts'
import { z } from 'zod'

/* What lives in the URL. Values that can't be read are dropped, because people edit and share links and that must not break a page. */

/** The filters every page shares. `service` is 'all' or a service name. */
export type Scope = { project: string; range: Range; service: string }

export const ScopeSearchSchema = z.object({
  project: z.string().optional().catch(undefined),
  /** Only set while the organization has no projects. Otherwise the project tells which one it is. */
  organization: z.string().optional().catch(undefined),
  range: RangeSchema.optional().catch(undefined),
  service: z.string().optional().catch(undefined),
})
export type ScopeSearch = z.infer<typeof ScopeSearchSchema>

export const OverviewSearchSchema = z.object({
  /** The service whose panel is open. Unlike `service`, it filters nothing. */
  open: z.string().optional().catch(undefined),
})

export const RoutesSearchSchema = z.object({
  show: z.literal('healthChecks').optional().catch(undefined),
  q: z.string().optional().catch(undefined),
  sort: z.enum(['count', 'p50', 'p95', 'errorRate']).optional().catch(undefined),
  order: z.literal('asc').optional().catch(undefined),
})
export type RoutesSearch = z.infer<typeof RoutesSearchSchema>

export const RequestsSearchSchema = z.object({
  q: z.string().optional().catch(undefined),
  status: RequestStatusSchema.optional().catch(undefined),
  route: z.string().optional().catch(undefined),
  sort: z.enum(['time', 'duration']).optional().catch(undefined),
  order: z.literal('asc').optional().catch(undefined),
  page: z.number().int().min(1).optional().catch(undefined),
  /** The area dragged on the chart: a time range and a latency range. */
  from: z.number().optional().catch(undefined),
  to: z.number().optional().catch(undefined),
  min: z.number().optional().catch(undefined),
  max: z.number().optional().catch(undefined),
})
export type RequestsSearch = z.infer<typeof RequestsSearchSchema>

/** The issues and errors pages. */
export const StatusSearchSchema = z.object({
  status: IssueStatusSchema.optional().catch(undefined),
})
