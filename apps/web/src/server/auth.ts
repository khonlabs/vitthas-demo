import { drizzleAdapter } from '@better-auth/drizzle-adapter/relations-v2'
import { PASSWORD_LENGTH } from '@vitthas/contracts'
import { type Database, schema } from '@vitthas/postgres'
import { betterAuth } from 'better-auth'
import { trustedOrigins } from './origin'

type AuthOptions = { secret: string; publicUrl?: string }

export const createAuth = (db: Database, { secret, publicUrl }: AuthOptions) =>
  betterAuth({
    secret,
    baseURL: publicUrl,
    basePath: '/api/auth',
    trustedOrigins: (request) => (request ? trustedOrigins(request.headers, publicUrl) : []),
    database: drizzleAdapter(db, { provider: 'pg', schema }),
    // Accounts are created in two ways only: during setup and from an invite link
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: PASSWORD_LENGTH.min,
      maxPasswordLength: PASSWORD_LENGTH.max,
      revokeSessionsOnPasswordReset: true,
    },
    // Only the hash of a reset link is stored, like an API key
    verification: { storeIdentifier: 'hashed' },
    user: { additionalFields: { isAdmin: { type: 'boolean', input: false, defaultValue: false } } },
    advanced: {
      database: { generateId: false },
      // Browsers don't send Secure cookies over HTTP, which is how a local network first opens this
      useSecureCookies: publicUrl?.startsWith('https://') ?? false,
    },
    // The warnings about base URL and IP are about choices made on purpose above
    logger: { level: 'error' },
    rateLimit: {
      // Without a proxy in front the real IP is unknown, so everyone shares one quota. It is enough for a team but too slow for guessing.
      customRules: { '/sign-in/email': { window: 60, max: 20 } },
    },
    telemetry: { enabled: false },
  })
export type Auth = ReturnType<typeof createAuth>
