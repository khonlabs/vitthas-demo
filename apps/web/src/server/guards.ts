import type { CurrentUser, OrganizationRole } from '@vitthas/contracts'
import { Elysia } from 'elysia'
import type { Context } from './context'
import { AdminOnlyError, NotFoundError, OwnerOnlyError } from './errors'
import { memberOf, projectFor } from './queries/access'

export const problemOfSignIn = { detail: 'Sign in first' } as const

export async function currentUser(
  { auth }: Pick<Context, 'auth'>,
  headers: Headers,
): Promise<CurrentUser | null> {
  const session = await auth.api.getSession({ headers })
  if (!session) return null
  const { id, name, email, isAdmin } = session.user
  return { id, name, email, isAdmin }
}

/** Checks that run before a handler. Routes declare them, such as `{ project: true }`, so handlers always get a verified value. */
export const guards = ({ auth, postgres }: Context) =>
  new Elysia({ name: 'guards' }).macro({
    /** Must be signed in. */
    user: {
      async derive({ request, status }) {
        const user = await currentUser({ auth }, request.headers)
        return user ? { user } : status(401, problemOfSignIn)
      },
    },
    /** Must be the admin. For settings that all organizations share. */
    admin: {
      async derive({ request, status }) {
        const user = await currentUser({ auth }, request.headers)
        if (!user) return status(401, problemOfSignIn)
        if (!user.isAdmin) throw new AdminOnlyError()
        return { user }
      },
    },
    /** `:organization` must be one the user is in. `'owner'` only lets its owners through. */
    organization: (needed: OrganizationRole) => ({
      async derive({ request, params, status }) {
        const user = await currentUser({ auth }, request.headers)
        if (!user) return status(401, problemOfSignIn)
        const { organization: id } = params as { organization: string }
        const membership = await memberOf(postgres, user.id, id)
        if (!membership) throw new NotFoundError()
        if (needed === 'owner' && membership.role !== 'owner') throw new OwnerOnlyError()
        return { user, organizationId: membership.organizationId, role: membership.role }
      },
    }),
    /** `:project` must be the slug of a project in an organization the user is in. Outsiders get the same answer as for a project that doesn't exist. */
    project: {
      async derive({ request, params, status }) {
        const user = await currentUser({ auth }, request.headers)
        if (!user) return status(401, problemOfSignIn)
        const found = await projectFor(postgres, user.id, (params as { project: string }).project)
        if (!found) throw new NotFoundError()
        return { user, ...found }
      },
    },
  })
