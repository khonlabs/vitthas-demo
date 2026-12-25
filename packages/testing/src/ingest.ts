import { join } from 'node:path'

const INGEST = join(import.meta.dir, '../../../apps/ingest/src/main.ts')

function freePort() {
  const server = Bun.serve({ port: 0, fetch: () => new Response() })
  const { port } = server
  server.stop(true)
  return port
}

/** ตัวรับ OTLP ตัวจริงที่เขียนลงฐานข้อมูลของเทสต์ `env` มาจาก `createTestDatabases()` */
export async function startIngest(env: Record<string, string>) {
  const port = String(freePort())
  const endpoint = `http://localhost:${port}`
  const ingest = Bun.spawn(['bun', INGEST], {
    env: { ...process.env, ...env, INGEST_PORT: port },
    stdout: 'ignore',
  })
  while (!(await fetch(`${endpoint}/health`).catch(() => null))?.ok) await Bun.sleep(50)
  return {
    endpoint,
    pid: ingest.pid,
    /** เขียนทุก trace ที่รับไว้ให้ครบก่อนปิด */
    async stop() {
      ingest.kill()
      await ingest.exited
    },
  }
}
