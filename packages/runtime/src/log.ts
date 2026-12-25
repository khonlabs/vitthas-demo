type Fields = Record<string, unknown>
type Level = 'info' | 'warn' | 'error'

const describe = (value: unknown) =>
  value instanceof Error ? { name: value.name, message: value.message, stack: value.stack } : value

/** One JSON line per event, readable with `docker compose logs` and easy to forward to other tools */
export function createLogger(app: string) {
  const write =
    (level: Level) =>
    (message: string, fields: Fields = {}) => {
      const values = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, describe(value)]))
      console[level](JSON.stringify({ time: new Date().toISOString(), level, app, message, ...values }))
    }
  return { info: write('info'), warn: write('warn'), error: write('error') }
}
export type Logger = ReturnType<typeof createLogger>
