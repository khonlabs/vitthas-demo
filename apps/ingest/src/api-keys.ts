import type { SamplingPolicy } from '@vitthas/contracts'
import { DEFAULT_SAMPLING_POLICY } from '@vitthas/contracts'
import { type Database, hashToken, schema } from '@vitthas/postgres'
import { eq } from 'drizzle-orm'

/** ยกเลิก key หรือแก้ sampling แล้วมีผลภายในเวลานี้ */
const TTL_MS = 30_000
/** กันคนที่สุ่ม key ผิดมาเรื่อย ๆ จนหน่วยความจำเต็ม */
const MAX_ENTRIES = 10_000

type KeyOwner = { projectId: string; policy: SamplingPolicy }
type Entry = { owner: Promise<KeyOwner | null>; expiresAt: number }

/** หาโปรเจกต์จาก API key โดยไม่ถาม PostgreSQL ทุกครั้งที่ SDK ส่งข้อมูล */
export function createKeyResolver(db: Database) {
  const cache = new Map<string, Entry>()
  const policies = new Map<string, SamplingPolicy>()

  async function lookup(keyHash: string): Promise<KeyOwner | null> {
    const found = await db.query.apiKey.findFirst({
      where: { keyHash, revokedAt: { isNull: true } },
      columns: { id: true, projectId: true },
      with: { samplingPolicy: { columns: { keepErrors: true, slowMs: true, baselinePercent: true } } },
    })
    if (!found) return null
    await db.update(schema.apiKey).set({ lastUsedAt: new Date() }).where(eq(schema.apiKey.id, found.id))
    policies.set(found.projectId, found.samplingPolicy)
    return { projectId: found.projectId, policy: found.samplingPolicy }
  }

  return {
    async resolve(key: string, now = Date.now()) {
      const keyHash = hashToken(key)
      const cached = cache.get(keyHash)
      if (cached && cached.expiresAt > now) return cached.owner
      if (cache.size >= MAX_ENTRIES) cache.clear()
      const owner = lookup(keyHash)
      cache.set(keyHash, { owner, expiresAt: now + TTL_MS })
      // ฐานข้อมูลล่มชั่วคราวต้องไม่ถูกจำไว้เป็นคำตอบ
      owner.catch(() => cache.delete(keyHash))
      return owner
    },
    policyOf: (projectId: string) => policies.get(projectId) ?? DEFAULT_SAMPLING_POLICY,
  }
}
export type KeyResolver = ReturnType<typeof createKeyResolver>
