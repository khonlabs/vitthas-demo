import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { launchTracedApp, type TracedApp } from '@vitthas/testing/traced-app'

const DATABASE_URL = 'postgres://vitthas:vitthas@localhost:5432/vitthas'

/** Run `bun run infra` first */
describe.each([
  ['bun', ['Bun.sql', 'postgres.js', 'pg']],
  ['node', ['postgres.js', 'pg']],
] as const)('database queries on %s', (runtime, clients) => {
  let app: TracedApp
  beforeAll(async () => {
    app = await launchTracedApp(`${import.meta.dir}/database-app.ts`, { runtime, env: { DATABASE_URL } })
  })
  afterAll(() => app[Symbol.asyncDispose]())

  test.each([...clients])(
    '%s gives the query name, the shape of the SQL and database errors',
    async (client) => {
      const { spans, outline } = await app.request(`/${client}`)
      expect(outline.filter((line) => !line.endsWith('connect'))).toEqual([
        'request GET /:client',
        '  handler placeOrder',
        '    db SELECT pg_class',
        '    db SELECT missing_table',
      ])
      const [found, missing] = spans
        .filter((span) => span.name.startsWith('SELECT'))
        .toSorted((a, b) => Number(a.startNano - b.startNano))
      expect(found!.attributes).toMatchObject({
        'db.system.name': 'postgresql',
        'db.query.text': 'SELECT oid FROM pg_class WHERE relname = ? AND oid <> $1',
      })
      expect(found!.failed).toBe(false)
      expect(missing!.failed).toBe(true)
      expect(missing!.exceptions[0]!['exception.message']).toContain(
        'relation "missing_table" does not exist',
      )
      expect(JSON.stringify(spans.map((span) => [span.attributes, span.exceptions]))).not.toContain('secret')
    },
  )
})
