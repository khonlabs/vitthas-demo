import { tracingChannel, type TracingChannelSubscribers } from 'node:diagnostics_channel'
import { safely } from './safely'
import { sanitizeSql, summarizeSql } from './sql'
import { startStep, type Step } from './step'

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

/** Libraries that announce the start and end of queries through `diagnostics_channel`, so their code needs no patching */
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

/** What a subscriber throws ends the whole process, because Node.js reports it as an uncaught exception */
function subscriber({ native, system }: Driver): Partial<TracingChannelSubscribers<Command>> {
  const steps = new WeakMap<Command, Step>()
  const end = (command: Command) => steps.get(command)?.end(command.error)
  return {
    start: (command) =>
      safely(() => {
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
      }),
    // Failed at once, without an async phase
    end: (command) => command.error !== undefined && end(command),
    // The answer has arrived. Time in the callback after this belongs to the app.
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
