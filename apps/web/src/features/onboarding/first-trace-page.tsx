import { useSuspenseQuery } from '@tanstack/react-query'
import type { Project } from '@vitthas/contracts'
import { toast } from 'sonner'
import { PageHeader } from '~/components/page'
import { Button } from '~/components/ui/button'
import { useCreateApiKey } from '~/features/connect/use-create-api-key'
import { queries } from '~/lib/queries'
import { useProject } from '~/lib/scope'
import { FirstConnection } from './first-connection'

/** Replaces every page that needs data until the project receives its first trace. */
export function FirstTracePage() {
  const project = useProject()
  // The new key belongs to one project
  return <WaitingProject key={project.id} project={project} />
}

function WaitingProject({ project: { name, slug, organizationId } }: { project: Project }) {
  const { data } = useSuspenseQuery(queries.connection(slug))
  const createKey = useCreateApiKey(slug)
  const create = () =>
    createKey.mutate(
      { name: `Key ${data.apiKeys.length + 1}` },
      { onError: (error) => toast.error(error.message) },
    )
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader
        title={`${name} has no data yet`}
        note="Follow these steps to connect your app. Every page fills up from there."
      />
      <FirstConnection
        organizationId={organizationId}
        project={slug}
        endpoint={data.endpoint}
        apiKey={createKey.data?.secret}
        keyHelp={
          !createKey.data && (
            <p className="mt-2 flex flex-wrap items-center gap-x-3 text-[13px]">
              Lost the API key?
              <Button variant="outline" size="sm" disabled={createKey.isPending} onClick={create}>
                Create a new one in this file
              </Button>
            </p>
          )
        }
      />
    </div>
  )
}
