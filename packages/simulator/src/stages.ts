import { type KnownFramework, type Layer, NATIVE, type Stage } from '@vitthas/semantics'
import type { Rng } from './random'
import type { ErrorDef, Failure, Node } from './scenario'

type Extra = Partial<Pick<Node, 'error' | 'native' | 'attributes'>>

/** The framework that uses MySQL in the simulation. The others use PostgreSQL. */
const MYSQL_USERS: KnownFramework[] = ['fiber', 'laravel']

/** Short name of a SQL statement, such as SELECT orders */
function sqlName(statement: string) {
  const verb = statement.split(' ', 1)[0]
  const table = /\b(?:FROM|INTO|UPDATE)\s+(\w+)/.exec(statement)?.[1]
  return `${verb} ${table}`
}

/** Helpers that build the steps of a service, named the way its framework names them */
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
    /** A background job, which starts the trace instead of a request */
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
        attributes: {
          'db.system.name': MYSQL_USERS.includes(framework) ? 'mysql' : 'postgresql',
          'db.query.text': statement,
        },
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
