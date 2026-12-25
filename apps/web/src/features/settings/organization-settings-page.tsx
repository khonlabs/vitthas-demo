import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import type { Organization, OrganizationInput } from '@vitthas/contracts'
import { toast } from 'sonner'
import { ConfirmButton } from '~/components/confirm-button'
import { PageHeader, Section, TextLink } from '~/components/page'
import { OrganizationForm } from '~/features/organizations/organization-form'
import { api } from '~/lib/api'
import { queries } from '~/lib/queries'
import { useOrganization, useProjectsIn } from '~/lib/scope'
import { useCurrentUser } from '~/lib/session'

export function OrganizationSettingsPage() {
  const organization = useOrganization()
  const isOwner = organization.role === 'owner'
  return (
    // A half-typed name belongs to the previous organization
    <div key={organization.id}>
      <PageHeader
        title={organization.name}
        note="Only people in this organization can see its projects and their data."
      />
      <div className="space-y-14">
        {isOwner && <RenameOrganization organization={organization} />}
        <LeaveOrganization organization={organization} />
        {isOwner && <DeleteOrganization organization={organization} />}
      </div>
    </div>
  )
}

function RenameOrganization({ organization }: { organization: Organization }) {
  const queryClient = useQueryClient()
  const rename = useMutation({
    mutationFn: (input: OrganizationInput) => api.renameOrganization(organization.id, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries(queries.organizations())
      toast.success('Name saved')
    },
  })
  return (
    <Section title="Rename">
      <OrganizationForm
        name={organization.name}
        action="Save"
        error={rename.error}
        onSubmit={rename.mutateAsync}
      />
    </Section>
  )
}

/** A full reload, so data from an organization the user can no longer see doesn't stay in memory. */
const useExit = (exit: () => Promise<unknown>) =>
  useMutation({
    mutationFn: exit,
    onSuccess: () => window.location.assign('/'),
    onError: (error) => toast.error(error.message),
  })

function LeaveOrganization({ organization }: { organization: Organization }) {
  const me = useCurrentUser()
  const { data: members } = useSuspenseQuery(queries.members(organization.id))
  const leave = useExit(() => api.removeMember(organization.id, me.id))
  const hasOtherOwner = members.some((member) => member.role === 'owner' && member.id !== me.id)
  if (organization.role === 'owner' && !hasOtherOwner)
    return (
      <Section
        title="Leave organization"
        note={
          <>
            You are the only owner. Make someone else an owner on the{' '}
            <TextLink to="/settings/members">members page</TextLink>
            before you leave.
          </>
        }
      />
    )
  return (
    <Section
      title="Leave organization"
      note="You will no longer see its projects, unless an owner invites you back."
    >
      <ConfirmButton
        variant="outline"
        size="lg"
        disabled={leave.isPending}
        title={`Leave ${organization.name}?`}
        description="Your account and your other organizations stay as they are."
        action="Leave organization"
        onConfirm={() => leave.mutate()}
      >
        Leave organization
      </ConfirmButton>
    </Section>
  )
}

function DeleteOrganization({ organization }: { organization: Organization }) {
  const projects = useProjectsIn(organization.id).length
  const remove = useExit(() => api.deleteOrganization(organization.id))
  return (
    <Section
      title="Delete organization"
      note={`${projects > 1 ? `All ${projects} projects` : 'Its project'} and their data are gone for good. The members keep their accounts.`}
    >
      <ConfirmButton
        variant="destructive"
        size="lg"
        disabled={remove.isPending}
        title={`Delete ${organization.name}?`}
        description="Everyone in it loses access to its projects right away. This can't be undone."
        action="Delete organization"
        typeToConfirm={organization.name}
        onConfirm={() => remove.mutate()}
      >
        Delete organization
      </ConfirmButton>
    </Section>
  )
}
