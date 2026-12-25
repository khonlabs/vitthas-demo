import { type ClickHouseClient, ClickHouseError, ClickHouseLogLevel, createClient } from '@clickhouse/client'
import { createQueryBuilder, logger } from '@hypequery/clickhouse'
import type { TelemetryRows } from './rows'
import type { IntrospectedSchema } from './schema.generated'

export type ClickHouseOptions = { url: string; username: string; password: string; database: string }

/** ตั้งค่าเดียวกันทุก process ระยะเวลาและจำนวนนับอยู่ในช่วงที่ number เก็บได้ตรง จึงไม่ต้องรับเป็นข้อความ */
const SETTINGS = {
  output_format_json_quote_64bit_integers: 0,
  date_time_input_format: 'best_effort',
  // ข้อความที่ถูกตัดกลาง emoji ทำให้ ClickHouse ไม่รับทั้งชุด
  input_format_json_throw_on_bad_escape_sequence: 0,
} as const

// hypequery พิมพ์ SQL ทุกคำสั่งลง console เป็นค่าเริ่มต้น
logger.configure({ level: 'error', enabled: false })

type InsertOptions = {
  /** ส่งชุดเดิมซ้ำด้วย token เดิมแล้วแถวไม่ซ้ำ จึงลองใหม่ได้แม้ไม่รู้ว่าครั้งก่อนสำเร็จหรือไม่ */
  token?: string
  signal?: AbortSignal
}

/** ข้อมูลเองผิดรูปแบบ ลองใหม่กี่ครั้งก็ไม่ผ่าน ต่างจากฐานข้อมูลที่ไม่พร้อมชั่วคราว */
export const isInvalidData = (error: unknown) =>
  error instanceof ClickHouseError && /^(CANNOT_PARSE_|INCORRECT_DATA$)/.test(error.type ?? '')

export function connectClickHouse(options: ClickHouseOptions) {
  const client: ClickHouseClient = createClient({
    ...options,
    clickhouse_settings: SETTINGS,
    // ทุกข้อผิดพลาดถูกส่งต่อให้ผู้เรียกบันทึกเองอยู่แล้ว
    log: { level: ClickHouseLogLevel.OFF },
  })
  /** ทุก query ผ่าน hypequery ค่าที่ผู้ใช้ส่งมาจึงเป็นพารามิเตอร์เสมอ ไม่ถูกต่อเข้าไปใน SQL */
  const query = createQueryBuilder<IntrospectedSchema>({
    client,
    parameterBinding: 'server',
    // ไม่อย่างนั้น hypequery จะสั่งทับ SETTINGS ให้ส่งจำนวนนับมาเป็นข้อความ
    integerJsonEncoding: 'server-default',
  })
  /** type ของแถวผูกกับชื่อตาราง เขียนผิดตารางไม่ผ่าน typecheck */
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
      // ผู้เรียกรวมเป็นชุดใหญ่มาแล้ว ให้ฐานข้อมูลรอรวมซ้ำมีแต่ช้าลง
      clickhouse_settings: { async_insert: 0, insert_deduplication_token: token },
    })
  }
  return { client, query, insert, close: () => client.close() }
}
export type ClickHouse = ReturnType<typeof connectClickHouse>
export type ClickHouseQuery = ClickHouse['query']
