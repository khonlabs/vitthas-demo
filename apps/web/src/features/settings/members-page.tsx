import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import type { Member, Organization, OrganizationRole } from '@vitthas/contracts'
import { KeyRound, UserMinus } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmButton } from '~/components/confirm-button'
import { PageHeader, Section } from '~/components/page'
import { OneTimeLink } from '~/components/share-link'
import { Badge } from '~/components/ui/badge'
import { Button } from '~/components/ui/button'
import { api } from '~/lib/api'
import { count, day } from '~/lib/format'
import { queries } from '~/lib/queries'
import { ROLES } from '~/lib/roles'
import { useOrganization } from '~/lib/scope'
import { useCurrentUser } from '~/lib/session'
import { Invitations } from './invitations'
import { RoleSelect } from './role-select'

export function MembersPage() {
  const organization = useOrganization()
  return (
    // A link created just now belongs to the previous organization
    <div key={organization.id}>
      <PageHeader
        title={`Members of ${organization.name}`}
        note="Everyone here sees all of the organization's projects. Owners can invite and remove people."
      />
      <div className="space-y-14">
        {organization.role === 'owner' && <Invitations organization={organization} />}
        <Members organization={organization} />
      </div>
    </div>
  )
}

function useMemberMutations(organization: string) {
  const queryClient = useQueryClient()
  const me = useCurrentUser()
  const onError = (error: Error) => toast.error(error.message)
  const refresh = (member: Member) =>
    Promise.all([
      queryClient.invalidateQueries(queries.members(organization)),
      // Changing your own role changes what the menu shows
      member.id === me.id && queryClient.invalidateQueries(queries.organizations()),
    ])
  return {
    setRole: useMutation({
      mutationFn: ({ member, role }: { member: Member; role: OrganizationRole }) =>
        api.setMemberRole(organization, member.id, role),
      onSuccess: async (_, { member, role }) => {
        await refresh(member)
        toast.success(`${member.name} is now ${role === 'owner' ? 'an owner' : 'a member'}`)
      },
      onError,
    }),
    remove: useMutation({
      mutationFn: (member: Member) => api.removeMember(organization, member.id),
      onSuccess: async (_, member) => {
        await refresh(member)
        toast.success(`Removed ${member.name}`)
      },
      onError,
    }),
    resetPassword: useMutation({
      mutationFn: (member: Member) => api.createPasswordReset(member.id),
      onError,
    }),
  }
}

function Members({ organization }: { organization: Organization }) {
  const { data: members } = useSuspenseQuery(queries.members(organization.id))
  const me = useCurrentUser()
  const { setRole, remove, resetPassword } = useMemberMutations(organization.id)
  const editable = organization.role === 'owner'
  return (
    <Section title={count(members.length, 'member')}>
      {resetPassword.data && (
        <div className="mb-4">
          <OneTimeLink
            title={`Send this link to ${resetPassword.variables.name} to set a new password. It works once, within 24 hours.`}
            path={`/reset-password/${resetPassword.data.token}`}
          />
        </div>
      )}
      <ul className="divide-y border-y">
        {members.map((member) => (
          <li key={member.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
            <div className="min-w-48 flex-1">
              <p className="flex items-center gap-2 font-medium">
                <span className="truncate">{member.name}</span>
                {member.id === me.id && <Badge variant="outline">You</Badge>}
              </p>
              <p className="truncate text-[13px] text-muted-foreground">
                {member.email}, joined on {day(member.joinedAt)}
              </p>
            </div>
            <div className="flex items-center gap-1">
              {editable ? (
                <RoleSelect
                  label={`Role of ${member.name}`}
                  value={member.role}
                  disabled={setRole.isPending}
                  onChange={(role) => setRole.mutate({ member, role })}
                />
              ) : (
                <span className="px-2 text-muted-foreground">{ROLES[member.role].label}</span>
              )}
              {/* A password opens every organization that person is in, so only the admin can do this */}
              {me.isAdmin && member.id !== me.id && (
                <Button
                  variant="ghost"
                  size="icon-lg"
                  title="Create a password reset link"
                  aria-label={`Create a password reset link for ${member.name}`}
                  disabled={resetPassword.isPending}
                  onClick={() => resetPassword.mutate(member)}
                >
                  <KeyRound aria-hidden />
                </Button>
              )}
              {editable && member.id !== me.id && (
                <ConfirmButton
                  variant="ghost"
                  size="icon-lg"
                  title={`Remove ${member.name}?`}
                  aria-label={`Remove ${member.name}`}
                  description="They lose access to this organization's projects right away. Projects, alert rules and API keys they created keep working."
                  action="Remove"
                  onConfirm={() => remove.mutate(member)}
                >
                  <UserMinus aria-hidden />
                </ConfirmButton>
              )}
            </div>
          </li>
        ))}
      </ul>
    </Section>
  )
}
