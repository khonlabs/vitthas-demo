import type { ClickHouse, TelemetryRows } from '@vitthas/clickhouse'
import type { Logger } from '@vitthas/runtime'

type Table = keyof TelemetryRows
const TABLES: Table[] = ['requests', 'spans', 'exceptions']

const RETRY_DELAYS_MS = [500, 2_000, 5_000]

/** เขียนเป็นชุดใหญ่ เพราะ ClickHouse ต้องรวมไฟล์ใหม่ทุกครั้งที่ INSERT */
export class BatchWriter {
  #pending: TelemetryRows = { requests: [], spans: [], exceptions: [] }
  #writing: Promise<void> = Promise.resolve()

  constructor(
    private readonly clickhouse: ClickHouse,
    private readonly log: Logger,
  ) {}

  add(rows: TelemetryRows) {
    this.#pending.requests.push(...rows.requests)
    this.#pending.spans.push(...rows.spans)
    this.#pending.exceptions.push(...rows.exceptions)
  }

  /** เขียนทีละชุดตามลำดับ ฐานข้อมูลที่ช้าจึงไม่ถูกซ้ำด้วยคำสั่งที่ซ้อนกัน */
  flush() {
    const batch = this.#pending
    if (TABLES.every((table) => batch[table].length === 0)) return this.#writing
    this.#pending = { requests: [], spans: [], exceptions: [] }
    this.#writing = this.#writing.then(async () => {
      await Promise.all(TABLES.map((table) => this.#insert(table, batch)))
    })
    return this.#writing
  }

  async #insert(table: Table, batch: TelemetryRows) {
    const values = batch[table]
    if (values.length === 0) return
    for (const delay of [...RETRY_DELAYS_MS, null]) {
      try {
        await this.clickhouse.insert(table, values)
        return
      } catch (error) {
        if (delay === null) {
          this.log.error('เขียน ClickHouse ไม่สำเร็จ ข้อมูลชุดนี้หายไป', { table, rows: values.length, error })
          return
        }
        await Bun.sleep(delay)
      }
    }
  }
}
