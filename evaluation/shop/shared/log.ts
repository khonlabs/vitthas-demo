import { AsyncLocalStorage } from 'node:async_hooks'
import { readFileSync } from 'node:fs'

const { name: service, version } = JSON.parse(readFileSync('package.json', 'utf8'))
const requestIds = new AsyncLocalStorage<string>()

export const REQUEST_ID = 'x-request-id'
export const requestId = () => requestIds.getStore()
export const withRequestId = <T>(id: string, run: () => T) => requestIds.run(id, run)

function write(level: string, message: string, fields: Record<string, unknown> = {}) {
  const line = { time: new Date().toISOString(), level, service, version, requestId: requestId(), message, ...fields }
  console.log(JSON.stringify(line))
}

export const log = {
  info: (message: string, fields?: Record<string, unknown>) => write('info', message, fields),
  warn: (message: string, fields?: Record<string, unknown>) => write('warn', message, fields),
  error: (message: string, error: unknown, fields?: Record<string, unknown>) =>
    write('error', message, {
      ...fields,
      error: error instanceof Error ? { type: error.name, message: error.message, stack: error.stack } : error,
    }),
}
