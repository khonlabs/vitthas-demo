type Fields = Record<string, unknown>
type Level = 'info' | 'warn' | 'error'

const describe = (value: unknown) =>
  value instanceof Error ? { name: value.name, message: value.message, stack: value.stack } : value

/** หนึ่งบรรทัดต่อหนึ่งเหตุการณ์เป็น JSON อ่านได้ด้วย `docker compose logs` และส่งต่อให้เครื่องมืออื่นได้ */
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
