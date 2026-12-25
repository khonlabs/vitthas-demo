import { compiled, param, rawAs } from '@hypequery/clickhouse'

/* Expressions used in several selects. Column names come only from code. Never join user input here. */

/** A whole hand-written SQL statement, for nested queries that are harder to read with the builder. Values are still sent apart from the SQL through `param`. */
export { compiled, param, rawAs }

/** A moment as epoch ms, as the API uses */
export const epochMs = <Alias extends string>(column: string, alias: Alias) =>
  rawAs<number, Alias>(`toUnixTimestamp64Milli(${column})`, alias)

/** An estimate with constant memory, however many rows there are */
export const quantile = <Alias extends string>(level: number, column: string, alias: Alias) =>
  rawAs<number, Alias>(`quantileTDigest(${level})(${column})`, alias)

export const count = <Alias extends string>(alias: Alias, condition?: string) =>
  rawAs<number, Alias>(condition ? `countIf(${condition})` : 'count()', alias)

/**
 * A value to compare with a time column. hypequery sends a Date as DateTime64(3), which compares with every precision,
 * but its type accepts only strings, which ClickHouse cannot convert when the precision differs from the column.
 */
export const instant = (ms: number) => new Date(ms) as unknown as string
