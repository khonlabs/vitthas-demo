import { join } from 'node:path'
import { $ } from 'bun'

const ROOT = join(import.meta.dir, '../..')
const MB = 1024 * 1024

export type Ingest = Awaited<ReturnType<typeof startIngest>>

/** ตัวรับตัวจริงเป็น process แยก จึงวัดหน่วยความจำได้โดยไม่ปนกับตัวส่ง */
export async function startIngest(env: Record<string, string>) {
  const port = String(20_000 + Math.floor(Math.random() * 20_000))
  const child = Bun.spawn(['bun', 'apps/ingest/src/main.ts'], {
    cwd: ROOT,
    env: { ...process.env, ...env, INGEST_PORT: port },
    stdout: 'ignore',
    stderr: 'inherit',
  })
  const endpoint = `http://127.0.0.1:${port}`
  while (!(await fetch(`${endpoint}/health`).catch(() => null))?.ok) await Bun.sleep(50)

  const memoryMb = async () => (Number(await $`ps -o rss= -p ${child.pid}`.text()) * 1024) / MB
  let peakMb = await memoryMb()
  const sampler = setInterval(async () => {
    peakMb = Math.max(peakMb, await memoryMb().catch(() => 0))
  }, 250)
  return {
    endpoint,
    /** หน่วยความจำสูงสุดตั้งแต่ถามครั้งก่อน */
    async takePeakMb() {
      const peak = peakMb
      peakMb = await memoryMb()
      return Math.round(peak)
    },
    async stop() {
      clearInterval(sampler)
      child.kill('SIGTERM')
      await child.exited
    },
  }
}
