import { z } from 'zod'

/** How the services of a project depend on each other and on their data stores. */
export const ServiceMapSchema = z.object({
  calls: z.array(z.object({ from: z.string(), to: z.string() })),
  /** `system` is the OpenTelemetry name, such as `postgresql`. */
  stores: z.array(z.object({ service: z.string(), system: z.string() })),
})
export type ServiceMap = z.infer<typeof ServiceMapSchema>
