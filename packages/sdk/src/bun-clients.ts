import { replaceMethods, wrapFunction } from './methods'
import { sanitizeSql, summarizeSql } from './sql'
import { type Step, startStep, traceCall } from './step'

type Connection = { adapter?: string; hostname?: string; port?: number; database?: string }
type Query = Record<symbol, unknown> & Record<string, (...args: unknown[]) => unknown>

/** ชื่อระบบตาม OpenTelemetry semantic conventions ที่ไม่อยู่ในนี้ใช้ชื่อเดียวกัน */
const SYSTEMS: Record<string, string> = { postgres: 'postgresql' }

/** คำสั่งเริ่มทำงานเมื่อถูก await หรือถูกสั่งตรง ๆ แล้วแต่อย่างใดเกิดก่อน */
const STARTS = ['then', 'execute', 'run']

/**
 * `Bun.sql` ไม่มีจุดให้ฟังเหมือน library อื่น แต่ทุกคำสั่งเป็น object ชนิดเดียวกัน จึงวัดจากจังหวะที่มันเริ่มและจบ
 * ส่วนประกอบของคำสั่งอยู่หลัง symbol ที่หาได้จากชื่อเท่านั้น
 */
function traceSql() {
  const sample = Bun.sql`` as unknown as Query
  const prototype = Object.getPrototypeOf(sample) as Query
  const symbols = Object.getOwnPropertySymbols(sample)
  const read = (query: Query, name: string) =>
    query[symbols.find(({ description }) => description === name) ?? Symbol()]
  const isQuery = (value: unknown): value is Query => Object.getPrototypeOf(Object(value)) === prototype

  /** ส่วนที่ประกอบจาก `sql` อีกชั้นเป็นคำสั่ง ไม่ใช่ค่า ส่วน `sql('orders')` คือชื่อตาราง */
  const textOf = (query: Query): string => {
    const strings = read(query, 'strings')
    if (!Array.isArray(strings)) return String(strings)
    const values = read(query, 'values') as unknown[]
    return strings
      .flatMap((part, i) => {
        if (i >= values.length) return [part]
        const value = values[i]
        const { value: identifier } = Object(value) as { value?: unknown }
        if (isQuery(value)) return [part, textOf(value)]
        return [part, typeof identifier === 'string' ? identifier : '?']
      })
      .join('')
  }

  const steps = new WeakMap<Query, Step | undefined>()
  const begin = (query: Query) => {
    if (steps.has(query)) return
    const { connectionInfo } = read(query, 'adapter') as { connectionInfo?: Connection }
    const { adapter = 'postgres', hostname, port, database } = connectionInfo ?? {}
    const system = SYSTEMS[adapter] ?? adapter
    const text = sanitizeSql(textOf(query), system)
    const step = startStep({
      name: summarizeSql(text),
      layer: 'db',
      native: 'Bun.sql',
      attributes: {
        'db.system.name': system,
        'db.namespace': database,
        'db.query.text': text,
        'server.address': hostname,
        'server.port': port,
      },
    })
    steps.set(query, step)
  }

  const before = (name: string, action: (query: Query, argument: unknown) => void) => {
    const original = prototype[name]!
    prototype[name] = function (this: Query, ...args) {
      action(this, args[0])
      return original.apply(this, args)
    }
  }
  for (const name of STARTS) before(name, begin)
  before('resolve', (query) => steps.get(query)?.end())
  before('reject', (query, error) => steps.get(query)?.end(error))
}

/** คำสั่งที่จัดการการเชื่อมต่อ ไม่ใช่การอ่านเขียนข้อมูล */
const REDIS_CONNECTION = new Set(['connect', 'close', 'duplicate', 'subscribe', 'unsubscribe'])

function traceRedis() {
  replaceMethods(Bun.RedisClient.prototype, (name, method) =>
    REDIS_CONNECTION.has(name)
      ? undefined
      : wrapFunction(method, (call, [command]) =>
          traceCall(
            startStep({
              name: String(name === 'send' ? command : name).toUpperCase(),
              layer: 'db',
              native: 'Bun.redis',
              attributes: { 'db.system.name': 'redis' },
            }),
            call,
          ),
        ),
  )
}

/** ฐานข้อมูลที่มากับ Bun โครงภายในอาจเปลี่ยนตามรุ่น ถ้าไม่ตรงแค่ไม่เห็นเวลาส่วนนั้น */
export function traceBunClients() {
  if (typeof Bun === 'undefined') return
  for (const trace of [traceSql, traceRedis]) {
    try {
      trace()
    } catch {
      // Bun รุ่นนี้ไม่มี client ตัวนี้ หรือโครงเปลี่ยนไป
    }
  }
}
