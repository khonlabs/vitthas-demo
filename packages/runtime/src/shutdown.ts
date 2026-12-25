import type { Logger } from './log'

/** Waits for running work before exiting. Docker sends SIGTERM, then waits 10 seconds before killing the process. */
export function onShutdown(log: Logger, close: () => Promise<unknown>) {
  let closing = false
  const handle = async (signal: string) => {
    if (closing) return
    closing = true
    log.info('Shutting down', { signal })
    try {
      await close()
      process.exit(0)
    } catch (error) {
      log.error('Shutdown did not finish cleanly', { error })
      process.exit(1)
    }
  }
  process.on('SIGTERM', handle)
  process.on('SIGINT', handle)
}
