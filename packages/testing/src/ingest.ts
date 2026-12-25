import { join } from 'node:path'

const INGEST = join(import.meta.dir, '../../../apps/ingest/src/main.ts')

async function freePort() {
  const server = Bun.serve({ port: 0, fetch: () => new Response() })
  const { port } = server
  await server.stop(true)
  return port
}

/** The real OTLP receiver writing to the test databases. `env` comes from `createTestDatabases()`. */
export async function startIngest(env: Record<string, string>) {
  const port = String(await freePort())
  const endpoint = `http://localhost:${port}`
  const ingest = Bun.spawn(['bun', INGEST], {
    env: { ...process.env, ...env, INGEST_PORT: port },
    stdout: 'ignore',
  })
  while (!(await fetch(`${endpoint}/health`).catch(() => null))?.ok) await Bun.sleep(50)
  return {
    endpoint,
    pid: ingest.pid,
    /** Writes every trace it has received before closing */
    async stop() {
      ingest.kill()
      await ingest.exited
    },
  }
}
