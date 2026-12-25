import { useQuery } from '@tanstack/react-query'
import { createLink } from '@tanstack/react-router'
import { BellRing, type LucideIcon, Rocket, UserPlus, X } from 'lucide-react'
import type { ComponentProps } from 'react'
import { Section } from '~/components/page'
import { Button } from '~/components/ui/button'
import { queries } from '~/lib/queries'
import { useOrganization, useProject } from '~/lib/scope'
import { useUi } from '~/stores/ui'

/** What to set up after connecting an app. Each step disappears once it is done. */
export function NextSteps() {
  const project = useProject()
  const organization = useOrganization()
  const hidden = useUi((s) => s.nextStepsHidden)
  const hide = useUi((s) => s.hideNextSteps)
  const options = { enabled: !hidden && !project.sample, throwOnError: false }
  const members = useQuery({ ...queries.members(organization.id), ...options })
  const alerts = useQuery({ ...queries.alerts(project.slug), ...options })
  const deploys = useQuery({ ...queries.deploys(project.slug), ...options })

  const alone = organization.role === 'owner' && members.data?.length === 1
  const unwatched = alerts.data?.length === 0
  // The first version seen counts as one deploy, but there is nothing to compare it with yet
  const oneVersion = deploys.data && deploys.data.length < 2
  if (!options.enabled || !(alone || unwatched || oneVersion)) return null
  return (
    <Section
      title="Next steps"
      className="mt-12"
      actions={
        <Button variant="ghost" size="sm" onClick={hide}>
          <X aria-hidden /> Hide
        </Button>
      }
    >
      <ul className="grid gap-3 md:grid-cols-[repeat(auto-fit,minmax(0,1fr))]">
        {oneVersion && (
          <StepLink
            to="/connect"
            icon={Rocket}
            title="Set the version on every deploy"
            note="Change service.version in .env, and Vitthas can tell what got worse after which deploy."
          />
        )}
        {unwatched && (
          <StepLink
            to="/alerts"
            icon={BellRing}
            title="Set up alerts"
            note="Know before your users do when an API is slow or failing."
          />
        )}
        {alone && (
          <StepLink
            to="/settings/members"
            icon={UserPlus}
            title="Invite your team"
            note="Add an email, then copy the link and send it in chat."
          />
        )}
      </ul>
    </Section>
  )
}

type StepProps = Omit<ComponentProps<'a'>, 'title'> & { icon: LucideIcon; title: string; note: string }

const StepLink = createLink(({ icon: Icon, title, note, ...props }: StepProps) => (
  <li className="relative flex gap-3 rounded-xl border p-4 transition-[border-color,box-shadow] duration-200 hover:border-primary/60 hover:shadow-md">
    <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
    <div className="min-w-0">
      <a {...props} className="row-link font-medium">
        {title}
      </a>
      <p className="text-[13px] text-pretty text-muted-foreground">{note}</p>
    </div>
  </li>
))
