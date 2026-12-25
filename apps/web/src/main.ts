import { join } from 'node:path'
import { createLogger, onShutdown, parseEnv } from '@vitthas/runtime'
import { serve } from 'srvx'
import { staticMiddleware } from 'srvx/static'
import { z } from 'zod'

/* จุดเริ่มของ production ตอนพัฒนา Vite เป็นคนเปิด server ให้ */

const ONE_YEAR_SECONDS = 31_536_000

const log = createLogger('web')
const { PORT } = parseEnv(z.object({ PORT: z.coerce.number().int().default(3000) }))

/** ค่าเริ่มต้นของ Bun คือ 10 วินาที การลองเชื่อมต่อ AI ก่อนบันทึกใช้เวลานานกว่านั้นได้ */
const IDLE_TIMEOUT_SECONDS = 60

/** ผลลัพธ์ของ `vite build` ซึ่งอยู่ข้างไฟล์นี้หลัง build */
const { default: app } = await import(join(import.meta.dir, 'server/server.js'))

const server = serve({
  port: PORT,
  silent: true,
  gracefulShutdown: false,
  bun: { idleTimeout: IDLE_TIMEOUT_SECONDS },
  middleware: [
    // ชื่อไฟล์มี hash ของเนื้อหา browser จึงเก็บไว้ใช้ได้ตลอด
    staticMiddleware({ dir: join(import.meta.dir, 'client'), maxAge: ONE_YEAR_SECONDS, immutable: true }),
  ],
  fetch: app.fetch,
})
await server.ready()
log.info('พร้อมใช้งาน', { port: PORT })

onShutdown(log, () => server.close())
