import { z } from 'zod'
import { RouteRefSchema } from './project'

/**
 * Paths that common frameworks, Docker and Kubernetes guides use for health checks.
 * Words that also mean something else, such as `/live`, only count at the top level, so `/streams/live` stays a real request.
 */
export const DEFAULT_HEALTH_CHECK_PATHS = [
  '*/health',
  '*/healthz',
  '*/healthcheck',
  '*/health-check',
  '*/health/live',
  '*/health/liveness',
  '*/health/ready',
  '*/health/readiness',
  '*/livez',
  '*/readyz',
  '*/ping',
  '/live',
  '/ready',
  '/alive',
  '/up',
]

const MAX_PATHS = 50

/** Requests to these paths are kept but not counted. `*` stands for any text. */
export const HealthCheckSettingsSchema = z.object({
  paths: z
    .array(z.string().trim())
    .overwrite((paths) => [...new Set(paths.filter(Boolean))])
    .max(MAX_PATHS, `Use at most ${MAX_PATHS} paths. One path with * can cover many.`)
    .refine((paths) => paths.every((path) => path.length <= 200), 'A path is longer than 200 characters')
    .refine((paths) => paths.every((path) => /^[/*]/.test(path)), 'Start every path with / or *')
    .refine(
      (paths) => paths.every((path) => /[^/*]/.test(path)),
      'A path needs more than / and *, or real requests would be left out too',
    ),
})
export type HealthCheckSettings = z.infer<typeof HealthCheckSettingsSchema>

/** A route that counts as a health check, and how often it was called */
export const HealthCheckRouteSchema = RouteRefSchema.extend({ count: z.number(), failures: z.number() })
export type HealthCheckRoute = z.infer<typeof HealthCheckRouteSchema>
