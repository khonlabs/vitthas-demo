import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { BackLink, PageHeader } from '~/components/page'
import { Button } from '~/components/ui/button'
import { useSignOut } from '~/hooks/use-sign-out'
import { api } from '~/lib/api'
import { queries } from '~/lib/queries'
import { useCurrentUser } from '~/lib/session'
import { OrganizationForm } from './organization-form'

export function NewOrganizationPage() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const hasOther = useSuspenseQuery(queries.organizations()).data.length > 0
  const create = useMutation({
    mutationFn: api.createOrganization,
    onSuccess: async ({ id }) => {
      await queryClient.invalidateQueries(queries.organizations())
      await navigate({ to: '/projects', search: { organization: id } })
    },
  })
  return (
    <div className="mx-auto w-full max-w-sm">
      <PageHeader
        back={hasOther && <BackLink to="/">Back</BackLink>}
        title="Create organization"
        note="Only the people you invite can see its projects."
      />
      <OrganizationForm
        action="Create organization"
        error={create.error}
        onSubmit={create.mutateAsync}
        wide
      />
      {!hasOther && <NoOrganization />}
    </div>
  )
}

/** For people who were removed from their last organization, or deleted their own. */
function NoOrganization() {
  const { email } = useCurrentUser()
  const signOut = useSignOut()
  return (
    <aside className="mt-10 space-y-3 border-t pt-6 text-[13px] text-muted-foreground">
      <p>
        {email} is not in any organization right now. To join someone else's, ask them for an invite link for
        this email and open it.
      </p>
      <Button variant="outline" size="sm" disabled={signOut.isPending} onClick={() => signOut.mutate()}>
        Sign out
      </Button>
    </aside>
  )
}
