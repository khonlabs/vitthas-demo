import { type KnownFramework, type Layer, NATIVE, type Stage } from '@vitthas/semantics'
import type { Rng } from './random'
import type { ErrorDef, Failure, Node } from './scenario'

type Extra = Partial<Pick<Node, 'error' | 'native' | 'attributes'>>

const DB_SYSTEM: Record<KnownFramework, 'postgresql' | 'mysql'> = {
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
  service: string,
  framework: KnownFramework,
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
    /** งานเบื้องหลัง เป็นจุดเริ่มแทน request */
    job: (name: string, self: number, children: Node[] = [], extra: Extra = {}): Node => ({
      ...stage('request')(name, self, children, extra),
      layer: 'job',
      native: 'queue consumer',
    }),
    middleware: stage('middleware'),
    interceptor: stage('interceptor'),
    guard: stage('guard'),
    pipe: stage('pipe'),
    handler: stage('handler'),
    provider: stage('provider'),
    sql: (statement: string, self: number, extra: Extra = {}) =>
      db(sqlName(statement), self, [], {
        attributes: { 'db.system.name': DB_SYSTEM[framework], 'db.query.text': statement },
        ...extra,
      }),
    redis: (command: string, self: number, extra: Extra = {}) =>
      db(command, self, [], {
        native: 'Redis client',
        attributes: { 'db.system.name': 'redis', 'db.query.text': command },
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

export const raise = (def: ErrorDef, r: Rng): Failure => ({
  type: def.type,
  message: def.message(r),
  stack: def.stack,
})
