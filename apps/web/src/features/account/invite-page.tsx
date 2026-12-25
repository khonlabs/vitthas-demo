import { useMutation, useSuspenseQuery } from '@tanstack/react-query'
import { Link, useParams } from '@tanstack/react-router'
import { AcceptInvitationInputSchema, type InvitationPreview } from '@vitthas/contracts'
import type { ReactNode } from 'react'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { PageHeader, TextLink } from '~/components/page'
import { Button, buttonVariants } from '~/components/ui/button'
import { useSignOut } from '~/hooks/use-sign-out'
import { api } from '~/lib/api'
import { queries } from '~/lib/queries'
import { ROLES } from '~/lib/roles'
import { useSignedIn } from './use-signed-in'

/** People who were invited only choose a name and password, or just join if they already have an account. */
export function InvitePage() {
  const { token } = useParams({ from: '/_focus/invite/$token' })
  const { user } = useSuspenseQuery(queries.session()).data
  const { data: invitation } = useSuspenseQuery(queries.invitation(token))
  const props = { token, invitation }
  if (user) return user.email === invitation.email ? <Join {...props} /> : <OtherAccount {...props} />
  return invitation.hasAccount ? <SignInFirst {...props} /> : <NewAccount {...props} />
}

type InviteProps = { token: string; invitation: InvitationPreview }

function Frame({ invitation, children }: { invitation: InvitationPreview; children: ReactNode }) {
  const { organization, invitedBy, role } = invitation
  const { label, can } = ROLES[role]
  return (
    <div className="mx-auto w-full max-w-sm">
      <PageHeader
        title={`${invitedBy ? `${invitedBy} invited you` : 'You are invited'} to ${organization.name}`}
        note={`Vitthas shows why your backend broke. You will join as ${label.toLowerCase()} and can ${can}.`}
      />
      {children}
    </div>
  )
}

const homeOf = ({ organization }: InvitationPreview) => `/?organization=${organization.id}`

function NewAccount({ token, invitation }: InviteProps) {
  const onSignedIn = useSignedIn()
  const accept = useMutation({
    mutationFn: (input: { name: string; password: string }) => api.acceptInvitation(token, input),
    onSuccess: () => onSignedIn(homeOf(invitation)),
  })
  const form = useAppForm({
    defaultValues: { name: '', password: '' },
    validationLogic: validateOnSubmit,
    validators: { onDynamic: AcceptInvitationInputSchema },
    onSubmit: ({ value }) => accept.mutateAsync(value).catch(() => {}),
  })
  return (
    <Frame invitation={invitation}>
      <form.AppForm>
        <form.FormBody error={accept.error} className="space-y-5">
          <p>
            <span className="block text-sm font-medium">Email you will sign in with</span>
            <span className="text-muted-foreground">{invitation.email}</span>
          </p>
          <input hidden type="email" autoComplete="username" value={invitation.email} readOnly />
          <form.AppField name="name">
            {(field) => <field.TextField label="Name" autoComplete="name" autoFocus />}
          </form.AppField>
          <form.AppField name="password">
            {(field) => (
              <field.TextField
                label="Password"
                type="password"
                autoComplete="new-password"
                hint="At least 10 characters"
              />
            )}
          </form.AppField>
          <form.SubmitButton>Create account and join</form.SubmitButton>
        </form.FormBody>
      </form.AppForm>
    </Frame>
  )
}

const SignInFirst = ({ token, invitation }: InviteProps) => (
  <Frame invitation={invitation}>
    <p className="mb-5">
      {invitation.email} already has an account. Sign in, and you will come back here to join.
    </p>
    <Link
      to="/login"
      search={{ next: `/invite/${token}` }}
      className={buttonVariants({ size: 'lg', className: 'w-full' })}
    >
      Sign in
    </Link>
  </Frame>
)

function Join({ token, invitation }: InviteProps) {
  const onJoined = useSignedIn()
  const join = useMutation({
    mutationFn: () => api.joinOrganization(token),
    // More projects become visible, so start over as if just signed in
    onSuccess: () => onJoined(homeOf(invitation)),
  })
  return (
    <Frame invitation={invitation}>
      {join.error && (
        <p role="alert" className="mb-4 text-critical-ink">
          {join.error.message}
        </p>
      )}
      <Button size="lg" className="w-full" disabled={join.isPending} onClick={() => join.mutate()}>
        Join {invitation.organization.name}
      </Button>
    </Frame>
  )
}

/** What organization owners see when they open someone else's link. The link stays unused. */
function OtherAccount({ token, invitation }: InviteProps) {
  const { user } = useSuspenseQuery(queries.session()).data
  const signOut = useSignOut(`/invite/${token}`)
  return (
    <div className="mx-auto w-full max-w-sm">
      <PageHeader
        title={`This link is for ${invitation.email}`}
        note={`You are signed in as ${user?.email}. The link has not been used. If you sent the invitation, pass the link on to them.`}
      />
      <div className="flex flex-wrap items-center gap-4">
        <Button
          variant="outline"
          size="lg"
          className="px-4"
          disabled={signOut.isPending}
          onClick={() => signOut.mutate()}
        >
          Sign out and use this link
        </Button>
        <TextLink to="/">Back to overview</TextLink>
      </div>
    </div>
  )
}
