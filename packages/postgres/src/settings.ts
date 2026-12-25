import { eq } from 'drizzle-orm'
import type { z } from 'zod'
import type { Database } from './client'
import { instanceSetting } from './schema'

/** การตั้งค่าหนึ่งเรื่องของทั้งระบบ เจ้าของเรื่องประกาศ `key` และ `schema` ไว้ใน packages/contracts */
export type Setting<T> = { key: string; schema: z.ZodType<T> }

type Sealer = { seal(text: string): Promise<string>; open(sealed: string): Promise<string> }

/** เข้ารหัสทั้งก้อน ผู้เพิ่มการตั้งค่าใหม่จึงไม่ต้องจำว่าช่องไหนเป็นค่าลับ */
export const createSettings = (db: Database, sealer: Sealer) => ({
  /**
   * null คือยังไม่ได้ตั้ง
   * ค่าที่เปิดไม่ได้เพราะเปลี่ยน VITTHAS_SECRET ก็เป็น null เจ้าของจึงใส่ใหม่จากหน้าตั้งค่าได้เลย
   */
  async read<T>({ key, schema }: Setting<T>): Promise<T | null> {
    const row = await db.query.instanceSetting.findFirst({ where: { key } })
    const opened = row && (await sealer.open(row.value).catch(() => null))
    return opened ? schema.parse(JSON.parse(opened)) : null
  },
  async save<T>({ key, schema }: Setting<T>, input: T) {
    const value = await sealer.seal(JSON.stringify(schema.parse(input)))
    await db
      .insert(instanceSetting)
      .values({ key, value })
      .onConflictDoUpdate({ target: instanceSetting.key, set: { value, updatedAt: new Date() } })
  },
  async remove({ key }: Pick<Setting<unknown>, 'key'>) {
    await db.delete(instanceSetting).where(eq(instanceSetting.key, key))
  },
})
export type Settings = ReturnType<typeof createSettings>
