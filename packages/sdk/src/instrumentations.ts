import { createRequire, syncBuiltinESMExports } from 'node:module'
import { join } from 'node:path'
import { registerInstrumentations } from '@opentelemetry/instrumentation'
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http'
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg'
import { UndiciInstrumentation } from '@opentelemetry/instrumentation-undici'
import { traceBunClients } from './bun-clients'
import { traceDrivers } from './drivers'

/** `pg` ที่โหลดไปแล้ว อาจเป็น dependency ของ package อื่นใน monorepo ที่แอปหาจากที่อยู่ของตัวเองไม่เจอ */
const LOADED_PG = /[\\/]node_modules[\\/](?:pg[\\/]lib|pg-pool)[\\/]index\.js$/

/**
 * instrumentation แก้ module ตอนที่มันถูก `require` แต่แอปเรียก SDK หลังจาก import ทุกอย่างแล้ว
 * จึงขอ module เดิมจาก cache อีกครั้ง ผู้ใช้จะได้ไม่ต้องเพิ่ม `--require` หรือสลับลำดับ import
 */
function reloadPatched() {
  const app = createRequire(process.argv[1] ?? join(process.cwd(), 'index.js'))
  const reload = (id: string) => {
    try {
      app(id)
    } catch {
      // แอปไม่ได้ใช้ library นี้
    }
  }
  for (const id of ['http', 'https', 'pg', 'pg-pool']) reload(id)
  for (const path of Object.keys(app.cache)) if (LOADED_PG.test(path)) reload(path)
  // `import { request } from 'node:http'` ชี้ไปที่ฟังก์ชันเดิมจนกว่าจะบอกให้ปรับตาม
  syncBuiltinESMExports()
}

/** คำขอขาออกและคำสั่งฐานข้อมูลที่ไม่ได้อยู่ในคำขอใด เช่นตอนเริ่มแอป ไม่ใช่งานที่ใครสั่งให้ทำ */
export function instrumentLibraries() {
  registerInstrumentations({
    instrumentations: [
      new HttpInstrumentation({ requireParentforOutgoingSpans: true }),
      new UndiciInstrumentation({ requireParentforSpans: true }),
      new PgInstrumentation({ requireParentSpan: true }),
    ],
  })
  reloadPatched()
  traceDrivers()
  traceBunClients()
}
