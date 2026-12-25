import { type AddressInfo, connect, createServer } from 'node:net'
import { Transform } from 'node:stream'
import { $ } from 'bun'

const CONTAINER = 'vitthas-evaluation-shop'
/** Roughly what a database on another machine adds, so an N+1 costs what it costs in production. */
const NETWORK_MS = 1

const docker = (...args: string[]) => $`docker ${args}`.quiet()
const psql = (sql: string) => docker('exec', CONTAINER, 'psql', '--username', 'postgres', '--command', sql)

/** A proxy that delays answers, because the database runs on the same machine as the apps. */
async function delayedPort(target: number) {
  const server = createServer((client) => {
    const database = connect({ host: '127.0.0.1', port: target, noDelay: true })
    const delay = new Transform({
      transform: (chunk, _, done) => void setTimeout(() => done(null, chunk), NETWORK_MS),
    })
    client.pipe(database)
    database.pipe(delay).pipe(client)
    for (const socket of [client, database])
      socket.on('error', () => {
        client.destroy()
        database.destroy()
      })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { port: (server.address() as AddressInfo).port, close: () => server.close() }
}

/** One PostgreSQL where every shop gets its own database, copied from the same template. */
export async function startShopDatabase(seedFile: string) {
  await docker('rm', '--force', '--volumes', CONTAINER).nothrow()
  await docker(
    'run',
    '--detach',
    '--name',
    CONTAINER,
    '--publish',
    '127.0.0.1::5432',
    '--env',
    'POSTGRES_PASSWORD=postgres',
    '--env',
    'POSTGRES_DB=shop',
    '--volume',
    `${seedFile}:/docker-entrypoint-initdb.d/database.sql:ro`,
    'postgres:19.0-alpine',
    '-c',
    'max_connections=500',
  )
  while ((await docker('exec', CONTAINER, 'pg_isready', '--host', '127.0.0.1').nothrow()).exitCode !== 0)
    await Bun.sleep(200)
  const published = await docker('port', CONTAINER, '5432/tcp').text()
  const proxy = await delayedPort(Number(published.trim().split(':').at(-1)))
  return {
    async create(name: string) {
      await psql(`CREATE DATABASE "${name}" TEMPLATE shop`)
      return `postgres://postgres:postgres@127.0.0.1:${proxy.port}/${name}`
    },
    async stop() {
      proxy.close()
      await docker('rm', '--force', '--volumes', CONTAINER)
    },
  }
}
