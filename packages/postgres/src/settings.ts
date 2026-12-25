import { and, eq, isNull } from 'drizzle-orm'
import type { z } from 'zod'
import type { Database } from './client'
import { setting } from './schema'

type Scope = 'instance' | 'organization'

/** One setting. Its owner declares it in packages/contracts, including whose setting it is. */
export type Setting<T, S extends Scope = Scope> = { scope: S; key: string; schema: z.ZodType<T> }

type Sealer = { seal(text: string): Promise<string>; open(sealed: string): Promise<string> }

/** Every value is encrypted as a whole, so nobody adding a setting has to remember which field is secret. */
export function createSettings(db: Database, sealer: Sealer) {
  const storeOf = <S extends Scope>(organizationId: string | null) => {
    const at = (key: string) =>
      and(
        eq(setting.key, key),
        organizationId ? eq(setting.organizationId, organizationId) : isNull(setting.organizationId),
      )
    return {
      /**
       * null when it was never set.
       * A value that can't be opened because VITTHAS_SECRET changed is null too, so it can be entered again.
       */
      async read<T>({ key, schema }: Setting<T, S>): Promise<T | null> {
        const [row] = await db.select({ value: setting.value }).from(setting).where(at(key))
        const opened = row && (await sealer.open(row.value).catch(() => null))
        return opened ? schema.parse(JSON.parse(opened)) : null
      },
      async save<T>({ key, schema }: Setting<T, S>, input: T) {
        const value = await sealer.seal(JSON.stringify(schema.parse(input)))
        await db
          .insert(setting)
          .values({ organizationId, key, value })
          .onConflictDoUpdate({
            target: [setting.organizationId, setting.key],
            set: { value, updatedAt: new Date() },
          })
      },
      async remove({ key }: Pick<Setting<unknown, S>, 'scope' | 'key'>) {
        await db.delete(setting).where(at(key))
      },
    }
  }
  return {
    ...storeOf<'instance'>(null),
    /** Settings that belong to one organization and are never visible to another. */
    of: (organizationId: string) => storeOf<'organization'>(organizationId),
  }
}
export type Settings = ReturnType<typeof createSettings>
