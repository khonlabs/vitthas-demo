import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { type Project, SAMPLE_PROJECT } from '@vitthas/contracts'
import { Ago } from '~/components/ago'
import { ConfirmButton } from '~/components/confirm-button'
import { Button, buttonVariants } from '~/components/ui/button'
import { useCreateSample } from '~/features/projects/use-create-sample'
import { useDeleteProject } from '~/features/projects/use-delete-project'
import { queries } from '~/lib/queries'
import { useProjectsIn } from '~/lib/scope'

/** Sits above every page of the sample project, so nobody takes it for a real system, and leads to connecting a real app. */
export function SampleBanner({ project }: { project: Project }) {
  const own = useProjectsIn(project.organizationId).find(({ sample }) => !sample)
  const { data } = useQuery({ ...queries.activity(project.slug), throwOnError: false })
  const create = useCreateSample(project.organizationId)
  const remove = useDeleteProject(project)
  const busy = create.isPending || create.isSuccess || remove.isPending || remove.isSuccess
  const primary = buttonVariants({ size: 'sm', className: 'px-3' })
  return (
    <aside
      aria-label="Sample data"
      className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border bg-card py-1.5 pr-1.5 pl-3"
    >
      <p className="mr-auto text-[13px]">
        <strong className="font-semibold">This is sample data.</strong>{' '}
        {/* No new data comes in, so the pages go empty once it is older than the selected range */}
        {data?.lastSeenAt && (
          <>
            Last request <Ago ts={data.lastSeenAt} />.
          </>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-1">
        {project.name === SAMPLE_PROJECT && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => create.mutate()}>
            Create a fresh set
          </Button>
        )}
        <ConfirmButton
          size="sm"
          variant="ghost"
          disabled={busy}
          title="Delete the sample data?"
          description="Your own projects stay as they are, and you can create the sample data again at any time."
          action="Delete sample data"
          onConfirm={() => remove.mutate()}
        >
          Delete
        </ConfirmButton>
        {own ? (
          <Link to="/" search={{ project: own.slug }} className={primary}>
            Go to {own.name}
          </Link>
        ) : (
          <Link to="/projects/new" search={{ organization: project.organizationId }} className={primary}>
            Connect your app
          </Link>
        )}
      </div>
    </aside>
  )
}
