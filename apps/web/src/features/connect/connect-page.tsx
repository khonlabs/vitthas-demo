import { useSuspenseQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { CreatedApiKey } from '@vitthas/contracts'
import { Plug } from 'lucide-react'
import { useState } from 'react'
import { PageHeader, Section } from '~/components/page'
import { EmptyState } from '~/components/states'
import { buttonVariants } from '~/components/ui/button'
import { ConnectGuide } from '~/features/onboarding/connect-guide'
import { queries } from '~/lib/queries'
import { useProject } from '~/lib/scope'
import { ApiKeys } from './api-keys'
import { Mapping } from './mapping'
import { Sampling } from './sampling'

export function ConnectPage() {
  const { slug, sample, organizationId } = useProject()
  return (
    <>
      <PageHeader
        title="Connect"
        note="Any app that sends traces with OpenTelemetry can connect. All it needs is the address and an API key."
      />
      {/* The new key and the values being tried out belong to one project */}
      <div key={slug} className="space-y-14">
        {sample ? <OwnProjectFirst organizationId={organizationId} /> : <Connection project={slug} />}
        <Sampling project={slug} />
        <Mapping />
      </div>
    </>
  )
}

function Connection({ project }: { project: string }) {
  const { data } = useSuspenseQuery(queries.connection(project))
  const [created, setCreated] = useState<CreatedApiKey>()
  return (
    <div className="grid items-start gap-x-12 gap-y-14 xl:grid-cols-2">
      <ApiKeys project={project} keys={data.apiKeys} created={created} onCreated={setCreated} />
      <Section title="Connect an app">
        <ConnectGuide endpoint={data.endpoint} apiKey={created?.secret} />
      </Section>
    </div>
  )
}

/** Real traces mixed into the sample data can't be separated again. */
const OwnProjectFirst = ({ organizationId }: { organizationId: string }) => (
  <div className="rounded-xl border border-dashed">
    <EmptyState
      icon={Plug}
      title="Connect your app to its own project"
      action={
        <Link
          to="/projects/new"
          search={{ organization: organizationId }}
          className={buttonVariants({ size: 'lg', className: 'px-4' })}
        >
          Create project
        </Link>
      }
    >
      This project only has sample data. Keeping them apart means it never mixes with your real traces.
    </EmptyState>
  </div>
)
