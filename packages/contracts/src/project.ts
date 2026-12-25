import { z } from 'zod'
import { FrameworkSchema, StatsSchema } from './common'
import { InsightSchema } from './deploy'

export const ServiceSchema = z.object({
  /** The `service.name` sent by the app */
  id: z.string(),
  framework: FrameworkSchema,
  kind: z.enum(['http', 'worker']),
})
export type Service = z.infer<typeof ServiceSchema>

export const RouteRefSchema = z.object({
  id: z.string(),
  method: z.string(),
  path: z.string(),
  service: z.string(),
})
export type RouteRef = z.infer<typeof RouteRefSchema>

/** Sample data takes several seconds to prepare. The UI waits for `ready` before showing it. */
export const SampleStatusSchema = z.enum(['preparing', 'ready'])
export type SampleStatus = z.infer<typeof SampleStatusSchema>

export const ProjectSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  /** Used in URLs of the web app and the API */
  slug: z.string(),
  name: z.string(),
  /** Null means a real project */
  sample: SampleStatusSchema.nullable(),
  services: z.array(ServiceSchema),
  routes: z.array(RouteRefSchema),
})
export type Project = z.infer<typeof ProjectSchema>

export const CreateProjectInputSchema = z.object({
  name: z.string().trim().min(1, 'Name the project').max(60, 'The name is longer than 60 characters'),
})
export type CreateProjectInput = z.infer<typeof CreateProjectInputSchema>

export const RenameProjectInputSchema = CreateProjectInputSchema

export const ApiKeySchema = z.object({
  id: z.string(),
  name: z.string(),
  /** The start of the key, to recognize which one it is */
  prefix: z.string(),
  createdAt: z.number(),
  lastUsedAt: z.number().nullable(),
})
export type ApiKey = z.infer<typeof ApiKeySchema>

/** `secret` is returned once, on creation. The database keeps only its hash. */
export const CreatedApiKeySchema = ApiKeySchema.extend({ secret: z.string() })
export type CreatedApiKey = z.infer<typeof CreatedApiKeySchema>

export const CreateApiKeyInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Name it so you remember where it is used')
    .max(60, 'The name is longer than 60 characters'),
})
export type CreateApiKeyInput = z.infer<typeof CreateApiKeyInputSchema>

/** What the user needs to make their app send traces */
export const ProjectConnectionSchema = z.object({
  /** Address of the OTLP receiver as seen from the machine that opened this page */
  endpoint: z.string(),
  apiKeys: z.array(ApiKeySchema),
})
export type ProjectConnection = z.infer<typeof ProjectConnectionSchema>

export const CreatedProjectSchema = z.object({
  slug: z.string(),
  name: z.string(),
  apiKey: CreatedApiKeySchema,
})
export type CreatedProject = z.infer<typeof CreatedProjectSchema>

/** The simulated system that new users can try. It has everything: a deploy that slowed things down, a repeated query and a new error. */
export const SAMPLE_PROJECT = 'Talad Shop'
export const CreatedSampleSchema = CreatedProjectSchema.pick({ slug: true })

/** The onboarding page uses this to wait for the first trace */
export const ProjectActivitySchema = z.object({
  firstTrace: z
    .object({
      id: z.string(),
      service: z.string(),
      framework: FrameworkSchema,
      method: z.string(),
      path: z.string(),
    })
    .nullable(),
  lastSeenAt: z.number().nullable(),
})
export type ProjectActivity = z.infer<typeof ProjectActivitySchema>

export const ProjectSummarySchema = z.object({
  slug: z.string(),
  stats: StatsSchema,
  trend: z.array(z.number().nullable()),
  openErrors: z.number(),
  insights: z.array(InsightSchema),
})
export type ProjectSummary = z.infer<typeof ProjectSummarySchema>
