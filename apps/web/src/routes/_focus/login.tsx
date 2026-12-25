import { createFileRoute, redirect } from '@tanstack/react-router'
import { z } from 'zod'
import { LoginPage } from '~/features/account/login-page'
import { queries } from '~/lib/queries'

/** Only pages on this site, so a shared link can't send people to another site after they sign in. */
const InternalPathSchema = z.string().regex(/^\/(?![/\\])/)

export const Route = createFileRoute('/_focus/login')({
  validateSearch: z.object({ next: InternalPathSchema.optional().catch(undefined) }),
  beforeLoad: async ({ context, search }) => {
    const { needsSetup, user } = await context.queryClient.ensureQueryData(queries.session())
    if (needsSetup) throw redirect({ to: '/setup' })
    if (user) throw redirect({ href: search.next ?? '/' })
  },
  head: () => ({ meta: [{ title: 'Sign in | Vitthas' }] }),
  component: LoginPage,
})
