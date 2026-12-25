import { sql } from 'drizzle-orm'
import { timestamp, uuid } from 'drizzle-orm/pg-core'

/** uuid v7 เรียงตามเวลาที่สร้าง index จึงไม่กระจัดกระจายเหมือน v4 */
export const id = () => uuid().primaryKey().default(sql`uuidv7()`)

export const time = () => timestamp({ withTimezone: true })
export const createdAt = () => time().notNull().defaultNow()
export const updatedAt = () =>
  time()
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date())
