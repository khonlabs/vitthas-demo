import { type ClickHouseClient, ClickHouseError, ClickHouseLogLevel, createClient } from '@clickhouse/client'
import { createQueryBuilder, logger } from '@hypequery/clickhouse'
import type { TelemetryRows } from './rows'
import type { IntrospectedSchema } from './schema.generated'

export type ClickHouseOptions = { url: string; username: string; password: string; database: string }

/** The same settings in every process. Durations and counts fit exactly in a number, so they need not arrive as text. */
const SETTINGS = {
  output_format_json_quote_64bit_integers: 0,
  date_time_input_format: 'best_effort',
  // Text cut through an emoji makes ClickHouse reject the whole batch
  input_format_json_throw_on_bad_escape_sequence: 0,
} as const

// hypequery prints every SQL statement to the console by default
logger.configure({ level: 'error', enabled: false })

type InsertOptions = {
  /** Sending a batch again with the same token adds no duplicate rows, so it is safe to retry without knowing whether it worked */
  token?: string
  signal?: AbortSignal
}

/** The data itself is malformed, so no retry will help, unlike a database that is briefly unavailable */
export const isInvalidData = (error: unknown) =>
  error instanceof ClickHouseError && /^(CANNOT_PARSE_|INCORRECT_DATA$)/.test(error.type ?? '')

export function connectClickHouse(options: ClickHouseOptions) {
  const client: ClickHouseClient = createClient({
    ...options,
    clickhouse_settings: SETTINGS,
    // Every error is already passed to the caller, which logs it
    log: { level: ClickHouseLogLevel.OFF },
  })
  /** Every query goes through hypequery, so user input is always a parameter and never joined into SQL */
  const query = createQueryBuilder<IntrospectedSchema>({
    client,
    parameterBinding: 'server',
    // Otherwise hypequery overrides SETTINGS and sends counts as text
    integerJsonEncoding: 'server-default',
  })
  /** Row types are tied to the table name, so writing to the wrong table fails the type check */
  const insert = async <T extends keyof TelemetryRows>(
    table: T,
    values: TelemetryRows[T],
    { token = crypto.randomUUID(), signal }: InsertOptions = {},
  ) => {
    if (values.length === 0) return
    await client.insert<unknown>({
      table,
      values,
      format: 'JSONEachRow',
      abort_signal: signal,
      // The caller already batches, so letting the database wait and batch again only slows it down
      clickhouse_settings: { async_insert: 0, insert_deduplication_token: token },
    })
  }
  return { client, query, insert, close: () => client.close() }
}
export type ClickHouse = ReturnType<typeof connectClickHouse>
export type ClickHouseQuery = ClickHouse['query']
