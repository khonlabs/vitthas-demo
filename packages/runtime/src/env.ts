import { z } from 'zod'

/**
 * The defaults match the databases in compose.dev.yml, so a developer machine needs no .env file.
 * For real use, docker-compose.yml sets everything.
 */
const EnvSchema = z.object({
  DATABASE_URL: z.url().default('postgres://vitthas:vitthas@localhost:5432/vitthas'),
  CLICKHOUSE_URL: z.url().default('http://localhost:8123'),
  CLICKHOUSE_USER: z.string().default('vitthas'),
  CLICKHOUSE_PASSWORD: z.string().default('vitthas'),
  CLICKHOUSE_DB: z.string().default('vitthas'),
  /** The address users open. Required behind HTTPS and used for links in alert messages. */
  PUBLIC_URL: z.url().optional(),
  /** Can be set by hand. Otherwise `migrate` generates one in SECRET_FILE. */
  VITTHAS_SECRET: z.string().min(32).optional(),
  SECRET_FILE: z.string().default('/data/secret'),
  RETENTION_DAYS: z.coerce.number().int().min(1).default(30),
  METRIC_RETENTION_DAYS: z.coerce.number().int().min(1).default(90),
})
export type Env = z.infer<typeof EnvSchema>

/** Variables set to an empty value in docker-compose.yml count as not set */
const withoutBlanks = (source: Record<string, string | undefined>) =>
  Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''))

/** Reads only variables declared in the schema, and stops at startup with the variable name when a value is invalid */
export function parseEnv<S extends z.ZodType>(
  schema: S,
  source: Record<string, string | undefined> = process.env,
) {
  const result = schema.safeParse(withoutBlanks(source))
  if (!result.success) throw new Error(`Invalid environment variables\n${z.prettifyError(result.error)}`)
  return result.data
}

export const readEnv = (source?: Record<string, string | undefined>): Env => parseEnv(EnvSchema, source)

export const clickHouseOptions = (env: Env) => ({
  url: env.CLICKHOUSE_URL,
  username: env.CLICKHOUSE_USER,
  password: env.CLICKHOUSE_PASSWORD,
  database: env.CLICKHOUSE_DB,
})
