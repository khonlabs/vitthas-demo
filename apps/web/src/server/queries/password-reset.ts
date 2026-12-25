import type { PasswordReset, PasswordResetLink } from '@vitthas/contracts'
import { createToken, type Database, schema } from '@vitthas/postgres'
import { eq } from 'drizzle-orm'
import type { Auth } from '../auth'
import { LinkExpiredError, NotFoundError } from '../errors'

const { verification } = schema

const RESET_AGE_MS = 24 * 60 * 60_000

type Stores = { postgres: Database; auth: Auth }

/** The format Better Auth's `resetPassword` uses to find a token. */
const identifierOf = (token: string) => `reset-password:${token}`

/**
 * A link to set a new password. The admin passes it on, so it works without SMTP.
 * A new link replaces that person's previous one.
 */
export async function createPasswordReset(
  { postgres, auth }: Stores,
  who: { id: string } | { email: string },
): Promise<PasswordResetLink> {
  const user = await postgres.query.user.findFirst({ where: who })
  if (!user) throw new NotFoundError()
  const { internalAdapter } = await auth.$context
  const token = createToken()
  const expiresAt = new Date(Date.now() + RESET_AGE_MS)
  await postgres.delete(verification).where(eq(verification.value, user.id))
  await internalAdapter.createVerificationValue({
    identifier: identifierOf(token),
    value: user.id,
    expiresAt,
  })
  return { token, expiresAt: expiresAt.getTime() }
}

/** Whose account a link is for, so people know whose password they are setting. */
export async function passwordResetOf({ postgres, auth }: Stores, token: string): Promise<PasswordReset> {
  const { internalAdapter } = await auth.$context
  const found = await internalAdapter.findVerificationValue(identifierOf(token))
  const user =
    found && found.expiresAt > new Date()
      ? await postgres.query.user.findFirst({ where: { id: found.value } })
      : undefined
  if (!user) throw new LinkExpiredError()
  return { name: user.name, email: user.email }
}
