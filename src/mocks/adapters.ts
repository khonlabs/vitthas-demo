import { fingerprintInput, hashParts } from '~/lib/fingerprint'
import { NATIVE, type Stage } from '~/lib/frameworks'
import type { Framework, Layer, ServiceId, SpanError } from '~/schemas'
import type { ErrorDef, Node } from './projects/types'
import type { Rng } from './random'

type Extra = Partial<Pick<Node, 'error' | 'native' | 'attributes'>>

const DB_SYSTEM: Record<Framework, 'postgresql' | 'mysql'> = {
  express: 'postgresql',
  fastify: 'postgresql',
  nestjs: 'postgresql',
  hono: 'postgresql',
  elysia: 'postgresql',
  gin: 'postgresql',
  spring: 'postgresql',
  fiber: 'mysql',
  laravel: 'mysql',
}

/** ชื่อสั้นของคำสั่ง SQL เช่น SELECT orders */
function sqlName(statement: string) {
  const verb = statement.split(' ', 1)[0]
  const table = /\b(?:FROM|INTO|UPDATE)\s+(\w+)/.exec(statement)?.[1]
  return `${verb} ${table}`
}

/** ตัวช่วยสร้างขั้นตอนของบริการหนึ่ง ใช้ชื่อเรียกตามเฟรมเวิร์กของบริการนั้น */
export function adapter(
  service: ServiceId,
  framework: Framework,
  natives: Partial<Record<Stage, string>> = {},
) {
  const names = { ...NATIVE[framework], ...natives }
  const stage =
    (key: Stage, layer: Layer = key === 'interceptor' ? 'middleware' : key) =>
    (name: string, self: number, children: Node[] = [], extra: Extra = {}): Node => ({
      service,
      framework,
      name,
      layer,
      native: names[key],
      self,
      children,
      ...extra,
    })
  const db = stage('db')
  return {
    request: stage('request'),
    middleware: stage('middleware'),
    interceptor: stage('interceptor'),
    guard: stage('guard'),
    pipe: stage('pipe'),
    handler: stage('handler'),
    provider: stage('provider'),
    sql: (statement: string, self: number, extra: Extra = {}) =>
      db(sqlName(statement), self, [], {
        attributes: { 'db.system': DB_SYSTEM[framework], 'db.statement': statement },
        ...extra,
      }),
    redis: (command: string, self: number, extra: Extra = {}) =>
      db(command, self, [], {
        native: 'Redis client',
        attributes: { 'db.system': 'redis', 'db.statement': command },
        ...extra,
      }),
    external: (name: string, self: number, children: Node[] = [], extra: Extra = {}): Node => ({
      service,
      framework,
      name,
      layer: 'external',
      native: names.http,
      self,
      children,
      ...extra,
    }),
  }
}

export function raise(def: ErrorDef, r: Rng): SpanError {
  const message = def.message(r)
  return {
    type: def.type,
    message,
    stack: def.stack,
    fingerprint: hashParts(fingerprintInput(def.type, message, def.stack)),
  }
}
