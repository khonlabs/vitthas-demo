import { cpus, totalmem } from 'node:os'
import { join } from 'node:path'

export const RESULTS = join(import.meta.dir, '../results')

export type Measured<T> = {
  measuredAt: string
  machine: { cpu: string; cpus: number; memoryGb: number }
  data: T
}

/** Keeps the raw value of every measurement. Tables and charts are built from it, so it can be checked or recomputed later. */
export function saveResults<T>(name: string, data: T) {
  const measured: Measured<T> = {
    measuredAt: new Date().toISOString(),
    machine: {
      cpu: cpus()[0]!.model,
      cpus: cpus().length,
      memoryGb: Math.round(totalmem() / 1024 ** 3),
    },
    data,
  }
  return Bun.write(join(RESULTS, `${name}.json`), `${JSON.stringify(measured, null, 1)}\n`)
}

export const readResults = <T>(name: string): Promise<Measured<T>> =>
  Bun.file(join(RESULTS, `${name}.json`)).json()
