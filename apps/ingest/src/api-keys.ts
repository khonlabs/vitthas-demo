import type { SamplingPolicy } from '@vitthas/contracts'
import { DEFAULT_SAMPLING_POLICY } from '@vitthas/contracts'
import { type Database, hashToken, schema } from '@vitthas/postgres'
import type { Logger } from '@vitthas/runtime'
import { eq } from 'drizzle-orm'
import { RecentMap } from './recent-map'

/** Revoking a key or changing the sampling policy takes effect within this time */
const TTL_MS = 30_000
/** Has to be shorter than the time an SDK waits for an answer, usually 10 seconds */
const LOOKUP_TIMEOUT_MS = 3_000
/** Stops someone who keeps sending random wrong keys from filling the memory */
const MAX_ENTRIES = 10_000

type KeyOwner = { projectId: string; policy: SamplingPolicy }
type Entry = { owner: Promise<KeyOwner | null>; expiresAt: number }

const timeout = (ms: number) =>
  new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error(`PostgreSQL did not answer within ${ms} ms`)), ms).unref(),
  )

/** Finds the project of an API key without asking PostgreSQL every time an SDK sends data */
export function createKeyResolver(db: Database, log: Logger) {
  const cache = new RecentMap<Entry>(MAX_ENTRIES)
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
      const owner = Promise.race([lookup(keyHash), timeout(LOOKUP_TIMEOUT_MS)]).catch((error) => {
        // A key that worked before keeps working while the database is down. A key never seen before must not be remembered as wrong.
        if (cached) {
          log.warn('Could not check the API key, using the previous result for now', { error })
          return cached.owner
        }
        cache.delete(keyHash)
        throw error
      })
      cache.set(keyHash, { owner, expiresAt: now + TTL_MS })
      return owner
    },
    policyOf: (projectId: string) => policies.get(projectId) ?? DEFAULT_SAMPLING_POLICY,
  }
}
export type KeyResolver = ReturnType<typeof createKeyResolver>
