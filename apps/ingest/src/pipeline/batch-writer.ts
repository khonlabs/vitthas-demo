import { setTimeout as sleep } from 'node:timers/promises'
import { type ClickHouse, isInvalidData, type TelemetryRows } from '@vitthas/clickhouse'
import type { Logger } from '@vitthas/runtime'
import { approximateBytes } from './byte-size'

type Entry = { rows: TelemetryRows; bytes: number }

/** ชุดหนึ่งใหญ่พอให้ ClickHouse ทำงานคุ้ม แต่ไม่ใหญ่จนตอนแปลงเป็น JSON กินหน่วยความจำอีกเท่าตัว */
const MAX_BATCH_BYTES = 16 * 1024 * 1024
const FIRST_RETRY_MS = 500
const MAX_RETRY_MS = 5_000

const merge = (entries: Entry[]): TelemetryRows => ({
  requests: entries.flatMap(({ rows }) => rows.requests),
  spans: entries.flatMap(({ rows }) => rows.spans),
  exceptions: entries.flatMap(({ rows }) => rows.exceptions),
})

/**
 * เขียนเป็นชุดใหญ่ทีละชุด เพราะ ClickHouse ต้องรวมไฟล์ใหม่ทุกครั้งที่ INSERT
 * ฐานข้อมูลไม่ตอบก็ถือชุดเดิมไว้แล้วลองใหม่จนกว่าจะได้ ผู้ที่คุมไม่ให้ค้างเกินหน่วยความจำคือ pipeline
 */
export class BatchWriter {
  #queue: Entry[] = []
  #bytes = 0
  #writing: Promise<void> | null = null
  readonly #giveUp = new AbortController()

  constructor(
    private readonly clickhouse: Pick<ClickHouse, 'insert'>,
    private readonly log: Logger,
  ) {}

  /** รวมชุดที่กำลังเขียนอยู่ด้วย */
  get bytes() {
    return this.#bytes
  }

  add(rows: TelemetryRows) {
    const bytes = approximateBytes(rows)
    this.#queue.push({ rows, bytes })
    this.#bytes += bytes
  }

  /** เริ่มเขียนทุกอย่างที่ค้าง ถ้ากำลังเขียนอยู่แล้วได้รอบเดิม */
  flush() {
    this.#writing ??= this.#writeAll().finally(() => {
      this.#writing = null
    })
    return this.#writing
  }

  /** เขียนส่วนที่เหลือให้หมดภายในเวลาที่กำหนด */
  async close(graceMs: number) {
    const timer = setTimeout(() => this.#giveUp.abort(), graceMs)
    do await this.flush()
    while (this.#queue.length > 0)
    clearTimeout(timer)
  }

  async #writeAll() {
    while (this.#queue.length > 0) {
      const batch = this.#nextBatch()
      if (!(await this.#write(merge(batch)))) {
        const lost = merge([...batch, ...this.#queue])
        this.log.error('ปิดก่อนที่ ClickHouse จะกลับมา ข้อมูลที่ค้างอยู่หายไป', { requests: lost.requests.length })
        this.#queue = []
        this.#bytes = 0
        return
      }
      this.#bytes -= batch.reduce((sum, entry) => sum + entry.bytes, 0)
    }
  }

  #nextBatch() {
    let bytes = 0
    const end = this.#queue.findIndex((entry) => {
      bytes += entry.bytes
      return bytes >= MAX_BATCH_BYTES
    })
    return this.#queue.splice(0, end === -1 ? this.#queue.length : end + 1)
  }

  /** false เมื่อต้องปิด process ก่อนเขียนสำเร็จ */
  async #write(rows: TelemetryRows) {
    // token เดิมทุกครั้งที่ลองใหม่ ชุดที่เขียนสำเร็จแล้วแต่คำตอบหายไปจึงไม่ถูกนับซ้ำ
    const token = crypto.randomUUID()
    const since = Date.now()
    for (let failures = 0; !this.#giveUp.signal.aborted; failures++) {
      try {
        await Promise.all([
          this.#insert('spans', rows.spans, token),
          this.#insert('exceptions', rows.exceptions, token),
        ])
        // หน้าจอเริ่มจาก requests เขียนทีหลังสุด คำขอที่เห็นในรายการจึงเปิดดูได้ครบเสมอ
        await this.#insert('requests', rows.requests, token)
        if (failures > 0) this.log.info('เขียน ClickHouse ได้แล้ว', { waitedMs: Date.now() - since })
        return true
      } catch (error) {
        if (failures === 0) this.log.warn('เขียน ClickHouse ไม่ได้ จะลองใหม่จนกว่าจะสำเร็จ', { error })
        const delay = Math.min(FIRST_RETRY_MS * 2 ** failures, MAX_RETRY_MS)
        await sleep(delay, undefined, { signal: this.#giveUp.signal }).catch(() => {})
      }
    }
    return false
  }

  /** แถวที่ฐานข้อมูลไม่รับถูกแบ่งครึ่งหาจนเจอแล้วข้าม แถวเดียวจึงไม่ทำให้ทั้งชุดหายหรือค้างตลอดไป */
  async #insert<T extends keyof TelemetryRows>(table: T, rows: TelemetryRows[T], token: string) {
    try {
      await this.clickhouse.insert(table, rows, { token, signal: this.#giveUp.signal })
    } catch (error) {
      if (!isInvalidData(error)) throw error
      if (rows.length === 1) {
        this.log.error('ClickHouse ไม่รับแถวนี้ ข้ามไป', { table, error })
        return
      }
      const middle = rows.length >> 1
      await this.#insert(table, rows.slice(0, middle) as TelemetryRows[T], `${token}a`)
      await this.#insert(table, rows.slice(middle) as TelemetryRows[T], `${token}b`)
    }
  }
}
