import { connectContext } from './server/context'
import { NotFoundError } from './server/errors'
import { createPasswordReset } from './server/queries/password-reset'

/*
 * The last way back in when the admin forgets the password. Only someone with access to the server can run it.
 *
 *   docker compose exec web bun apps/web/dist/reset-password.js you@example.com
 */

const email = process.argv[2]?.toLowerCase()
if (!email) {
  console.error('Add the account email after the command')
  process.exit(1)
}

const context = await connectContext()
try {
  const { token } = await createPasswordReset(context, { email })
  const address = context.publicUrl ?? `http://localhost:${process.env.WEB_PORT || 3000}`
  console.log(
    `Open this link to set a new password. It works once, within 24 hours.\n${new URL(`/reset-password/${token}`, address)}`,
  )
} catch (error) {
  if (!(error instanceof NotFoundError)) throw error
  console.error(`No account uses ${email}`)
  process.exitCode = 1
} finally {
  await Promise.all([context.postgres.close(), context.clickhouse.close()])
}
