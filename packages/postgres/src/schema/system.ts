import { snakeCase, text } from 'drizzle-orm/pg-core'
import { time, updatedAt } from './columns'

/** การตั้งค่าของทั้งระบบ เช่นผู้ให้บริการ AI และ SMTP อ่านและเขียนผ่าน `createSettings` ซึ่งเข้ารหัสให้ */
export const instanceSetting = snakeCase.table('instance_setting', {
  key: text().primaryKey(),
  value: text().notNull(),
  updatedAt: updatedAt(),
})

/** ผลรอบล่าสุดของงานเบื้องหลังแต่ละอย่าง ใช้ดูว่างานไหนหยุดเดินหรือล้มเหลว */
export const jobState = snakeCase.table('job_state', {
  name: text().primaryKey(),
  lastStartedAt: time(),
  lastSucceededAt: time(),
  lastError: text(),
})
