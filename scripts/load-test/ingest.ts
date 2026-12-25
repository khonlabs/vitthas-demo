import { startIngest } from '@vitthas/testing'
import { $ } from 'bun'

const MB = 1024 * 1024

/** The receiver runs as its own process, so its memory can be measured without the sender's */
export async function startMeasuredIngest(env: Record<string, string>) {
  const { endpoint, pid, stop } = await startIngest(env)

  const memoryMb = async () => (Number(await $`ps -o rss= -p ${pid}`.text()) * 1024) / MB
  let peakMb = await memoryMb()
  const sampler = setInterval(async () => {
    peakMb = Math.max(peakMb, await memoryMb().catch(() => 0))
  }, 250)
  return {
    endpoint,
    /** Peak memory since the last time it was asked */
    async takePeakMb() {
      const peak = peakMb
      peakMb = await memoryMb()
      return Math.round(peak)
    },
    async stop() {
      clearInterval(sampler)
      await stop()
    },
  }
}
