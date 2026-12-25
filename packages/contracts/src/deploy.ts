import { z } from 'zod'
import { LayerSchema, LayerTimesSchema } from './common'

export const DeploySourceSchema = z.enum(['detected', 'reported'])

export const DeploySchema = z.object({
  id: z.string(),
  service: z.string(),
  environment: z.string(),
  version: z.string(),
  previousVersion: z.string().nullable(),
  ts: z.number(),
  /** detected means the system saw the new version by itself, so there is no commit information */
  source: DeploySourceSchema,
  commit: z.string().nullable(),
  message: z.string().nullable(),
  author: z.string().nullable(),
  filesChanged: z.array(z.string()),
})
export type Deploy = z.infer<typeof DeploySchema>

/** Body of `POST /v1/deploys`, called by CI with the project's API key */
export const ReportDeployInputSchema = z.object({
  service: z.string().min(1).max(200),
  version: z.string().min(1).max(200),
  environment: z.string().min(1).max(100).default('default'),
  commit: z.string().max(64).optional(),
  message: z.string().max(1000).optional(),
  author: z.string().max(200).optional(),
  filesChanged: z.array(z.string().max(500)).max(500).default([]),
  deployedAt: z.iso.datetime({ offset: true }).optional(),
})
export type ReportDeployInput = z.infer<typeof ReportDeployInputSchema>

const RouteSideSchema = z.object({
  count: z.number(),
  /** p95 and time per layer come from successful requests, so failed ones do not make a route look faster or slower */
  p95: z.number(),
  errorRate: z.number(),
  /** Average time per request */
  layers: LayerTimesSchema,
})
export type RouteSide = z.infer<typeof RouteSideSchema>

export const RouteCompareSchema = z.object({
  routeId: z.string(),
  method: z.string(),
  path: z.string(),
  before: RouteSideSchema,
  after: RouteSideSchema,
  /** unsure means too few requests to conclude */
  verdict: z.enum(['slower', 'faster', 'errors', 'same', 'unsure']),
  /** The layer whose average time changed the most */
  topLayer: LayerSchema,
  topLayerDelta: z.number(),
})
export type RouteCompare = z.infer<typeof RouteCompareSchema>

export const DeployDetailSchema = z.object({
  deploy: DeploySchema,
  windowMinutes: z.number(),
  /** Shorter than windowMinutes right after a deploy */
  afterMinutes: z.number(),
  routes: z.array(RouteCompareSchema),
  newErrors: z.array(
    z.object({ fingerprint: z.string(), type: z.string(), message: z.string(), count: z.number() }),
  ),
})
export type DeployDetail = z.infer<typeof DeployDetailSchema>

/** Routes that got worse after the deploy, with an example trace to open */
export const InsightSchema = z.object({
  deploy: DeploySchema,
  route: RouteCompareSchema,
  /** Null when sampling kept no trace of that period */
  sampleTraceId: z.string().nullable(),
})
export type Insight = z.infer<typeof InsightSchema>
