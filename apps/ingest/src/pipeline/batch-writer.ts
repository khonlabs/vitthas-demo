import { setTimeout as sleep } from 'node:timers/promises'
import { type ClickHouse, isInvalidData, type TelemetryRows } from '@vitthas/clickhouse'
import type { Logger } from '@vitthas/runtime'
import { approximateBytes } from './byte-size'

type Entry = { rows: TelemetryRows; bytes: number }

/** A batch large enough to be worth it for ClickHouse, but not so large that turning it into JSON doubles the memory */
const MAX_BATCH_BYTES = 16 * 1024 * 1024
const FIRST_RETRY_MS = 500
const MAX_RETRY_MS = 5_000

const merge = (entries: Entry[]): TelemetryRows => ({
  requests: entries.flatMap(({ rows }) => rows.requests),
  spans: entries.flatMap(({ rows }) => rows.spans),
  exceptions: entries.flatMap(({ rows }) => rows.exceptions),
})

/**
 * Writes large batches one at a time, because ClickHouse has to merge new files after every INSERT.
 * When the database does not answer, it holds the same batch and retries until it works. The pipeline limits how much can pile up in memory.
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

  /** Includes the batch being written */
  get bytes() {
    return this.#bytes
  }

  add(rows: TelemetryRows) {
    const bytes = approximateBytes(rows)
    this.#queue.push({ rows, bytes })
    this.#bytes += bytes
  }

  /** Starts writing everything that is waiting. When already writing, returns the current round. */
  flush() {
    this.#writing ??= this.#writeAll().finally(() => {
      this.#writing = null
    })
    return this.#writing
  }

  /** Writes what is left within the given time */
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
        this.log.error('Stopped before ClickHouse came back, waiting data was lost', {
          requests: lost.requests.length,
        })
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

  /** False when the process had to stop before the write worked */
  async #write(rows: TelemetryRows) {
    // The same token on every retry, so a batch that was written but whose answer was lost is not counted twice
    const token = crypto.randomUUID()
    const since = Date.now()
    for (let failures = 0; !this.#giveUp.signal.aborted; failures++) {
      try {
        await Promise.all([
          this.#insert('spans', rows.spans, token),
          this.#insert('exceptions', rows.exceptions, token),
        ])
        // The UI starts from requests. Writing them last means every request in the list can be opened in full.
        await this.#insert('requests', rows.requests, token)
        if (failures > 0) this.log.info('Writing to ClickHouse works again', { waitedMs: Date.now() - since })
        return true
      } catch (error) {
        if (failures === 0) this.log.warn('Cannot write to ClickHouse, retrying until it works', { error })
        const delay = Math.min(FIRST_RETRY_MS * 2 ** failures, MAX_RETRY_MS)
        await sleep(delay, undefined, { signal: this.#giveUp.signal }).catch(() => {})
      }
    }
    return false
  }

  /** Rows the database rejects are found by splitting in half and then skipped, so one row never loses or blocks the whole batch */
  async #insert<T extends keyof TelemetryRows>(table: T, rows: TelemetryRows[T], token: string) {
    try {
      await this.clickhouse.insert(table, rows, { token, signal: this.#giveUp.signal })
    } catch (error) {
      if (!isInvalidData(error)) throw error
      if (rows.length === 1) {
        this.log.error('ClickHouse rejected this row, skipping it', { table, error })
        return
      }
      const middle = rows.length >> 1
      await this.#insert(table, rows.slice(0, middle) as TelemetryRows[T], `${token}a`)
      await this.#insert(table, rows.slice(middle) as TelemetryRows[T], `${token}b`)
    }
  }
}
