import { type TracingChannelSubscribers, tracingChannel } from 'node:diagnostics_channel'
import { sanitizeSql, summarizeSql } from './sql'
import { type Step, startStep } from './step'

type Command = {
  query?: string
  command?: string
  batchSize?: number
  database?: string | number
  serverAddress?: string
  serverPort?: number
  error?: unknown
}
type Driver = { native: string; system: string; channels: string[] }

/** library ที่ประกาศจุดเริ่มและจบของคำสั่งผ่าน `diagnostics_channel` เอง จึงไม่ต้องแก้โค้ดของมัน */
const DRIVERS: Driver[] = [
  { native: 'postgres.js', system: 'postgresql', channels: ['postgres:query'] },
  { native: 'mysql2', system: 'mysql', channels: ['mysql2:query', 'mysql2:execute'] },
  { native: 'ioredis', system: 'redis', channels: ['ioredis:command', 'ioredis:batch'] },
  { native: 'node-redis', system: 'redis', channels: ['node-redis:command', 'node-redis:batch'] },
]

function describe({ query, command, batchSize }: Command, system: string) {
  if (query === undefined) return { name: command?.toUpperCase() ?? `PIPELINE ${batchSize ?? ''}`.trim() }
  const text = sanitizeSql(query, system)
  return { name: summarizeSql(text), text }
}

function subscriber({ native, system }: Driver): Partial<TracingChannelSubscribers<Command>> {
  const steps = new WeakMap<Command, Step>()
  const end = (command: Command) => steps.get(command)?.end(command.error)
  return {
    start(command) {
      const { name, text } = describe(command, system)
      const step = startStep({
        name,
        layer: 'db',
        native,
        attributes: {
          'db.system.name': system,
          'db.namespace': command.database === undefined ? undefined : String(command.database),
          'db.query.text': text,
          'server.address': command.serverAddress,
          'server.port': command.serverPort,
        },
      })
      if (step) steps.set(command, step)
    },
    // ล้มเหลวทันทีโดยไม่มีช่วง async ตามมา
    end: (command) => command.error !== undefined && end(command),
    // ได้คำตอบแล้ว เวลาของ callback หลังจากนี้เป็นของแอป
    asyncStart: end,
  }
}

export function traceDrivers() {
  for (const driver of DRIVERS) {
    for (const channel of driver.channels) {
      tracingChannel<Command>(channel).subscribe(subscriber(driver) as TracingChannelSubscribers<Command>)
    }
  }
}
