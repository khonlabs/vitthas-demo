import type { Logger } from './log'

/** รอให้งานที่ค้างอยู่เสร็จก่อนปิด Docker ส่ง SIGTERM แล้วรอ 10 วินาทีก่อนบังคับหยุด */
export function onShutdown(log: Logger, close: () => Promise<unknown>) {
  let closing = false
  const handle = async (signal: string) => {
    if (closing) return
    closing = true
    log.info('กำลังปิด', { signal })
    try {
      await close()
      process.exit(0)
    } catch (error) {
      log.error('ปิดไม่สมบูรณ์', { error })
      process.exit(1)
    }
  }
  process.on('SIGTERM', handle)
  process.on('SIGINT', handle)
}
