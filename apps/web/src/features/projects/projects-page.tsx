import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { Organization, Project, ProjectSummary, Range } from '@vitthas/contracts'
import { frameworkLabel } from '@vitthas/semantics'
import { Boxes, Plus, UserPlus } from 'lucide-react'
import { ToneBadge } from '~/components/badges'
import { SparkLine } from '~/components/charts/spark'
import { PageHeader } from '~/components/page'
import { ProjectMark } from '~/components/project-mark'
import { describeChange } from '~/components/route-change'
import { EmptyState, PageSkeleton, Stale } from '~/components/states'
import { Badge } from '~/components/ui/badge'
import { Button, buttonVariants } from '~/components/ui/button'
import { TrySample } from '~/features/onboarding/try-sample'
import { count, int, ms, percent } from '~/lib/format'
import { queries } from '~/lib/queries'
import { scopeSearch, useOrganization, useProjectsIn, useScope } from '~/lib/scope'

export function ProjectsPage() {
  const { range } = useScope()
  const organization = useOrganization()
  const projects = useProjectsIn(organization.id)
  const { data, isPlaceholderData } = useQuery(queries.projectSummaries(organization.id, range))
  if (!data) return <PageSkeleton />
  if (projects.length === 0) return <NoProjects organization={organization} />
  return (
    <Stale active={isPlaceholderData}>
      <PageHeader
        title={headline(data)}
        note={`Every project in ${organization.name}. Each service uses the adapter for its own framework, but they all send the same kind of data.`}
        actions={<NewProjectLink organization={organization} />}
      />
      <ul className="grid gap-4">
        {projects.map((project) => {
          // A new project has no numbers until the next load
          const summary = data.find((s) => s.slug === project.slug)
          return summary && <ProjectRow key={project.id} project={project} summary={summary} range={range} />
        })}
      </ul>
    </Stale>
  )
}

const NewProjectLink = ({ organization }: { organization: Organization }) => (
  <Link
    to="/projects/new"
    search={{ organization: organization.id }}
    className={buttonVariants({ size: 'lg', className: 'px-4' })}
  >
    <Plus aria-hidden /> Create project
  </Link>
)

/** For a new organization, inviting people first or creating a project first are both fine. */
const NoProjects = ({ organization }: { organization: Organization }) => (
  <div className="mx-auto w-full max-w-2xl">
    <EmptyState
      icon={Boxes}
      title={<h1>{organization.name} has no projects yet</h1>}
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <NewProjectLink organization={organization} />
          {organization.role === 'owner' && (
            <Button
              variant="outline"
              size="lg"
              className="px-4"
              nativeButton={false}
              render={<Link to="/settings/members" />}
            >
              <UserPlus aria-hidden /> Invite people
            </Button>
          )}
        </div>
      }
    >
      A project holds all services that work together. Everyone in this organization sees the projects you
      create here.
    </EmptyState>
    <TrySample organizationId={organization.id} />
  </div>
)

/** The most urgent thing across all projects. */
function headline(summaries: ProjectSummary[]) {
  const slower = summaries.filter((s) => s.insights.length > 0).length
  if (slower) return `Routes got worse after a deploy in ${slower} of ${count(summaries.length, 'project')}`
  const failing = summaries.filter((s) => s.openErrors > 0).length
  if (failing)
    return `${failing} of ${count(summaries.length, 'project')} ${failing === 1 ? 'has' : 'have'} open errors`
  return 'No open errors in any project'
}

function ProjectRow({
  project,
  summary,
  range,
}: {
  project: Project
  summary: ProjectSummary
  range: Range
}) {
  const { stats, trend, openErrors, insights } = summary
  return (
    <li className="relative grid gap-x-8 gap-y-5 rounded-xl border p-5 transition-[border-color,box-shadow] duration-200 hover:border-primary/60 hover:shadow-md lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]">
      <div className="min-w-0">
        <div className="flex items-center gap-3">
          <ProjectMark name={project.name} className="bg-primary text-primary-foreground" />
          <div>
            <h2 className="text-lg leading-tight font-semibold">
              <Link
                to="/"
                search={scopeSearch({ project: project.slug, range, service: 'all' })}
                className="row-link"
              >
                {project.name}
              </Link>
            </h2>
            <p className="text-[13px] text-muted-foreground">
              {project.sample ? 'Sample data' : project.slug}
            </p>
          </div>
        </div>
        <ul className="mt-4 flex flex-wrap gap-2">
          {project.services.map((s) => (
            <li key={s.id}>
              <Badge variant="outline" className="h-7 gap-1.5 rounded-md px-2.5 text-[13px] font-normal">
                {s.id}
                <span className="font-medium">{frameworkLabel(s.framework)}</span>
              </Badge>
            </li>
          ))}
        </ul>
        <Status insights={insights} openErrors={openErrors} />
      </div>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-8 gap-y-3 lg:justify-end">
        <SparkLine values={trend} width={200} height={64} label={`p95 trend for ${project.name}`} />
        <dl className="grid grid-cols-3 gap-6 tabular-nums">
          <Figure label="p95" value={ms(stats.p95)} />
          <Figure label="Failed" value={percent(stats.errorRate)} />
          <Figure label="Requests" value={int(stats.count)} />
        </dl>
      </div>
    </li>
  )
}

const CHIPS = 2

function Status({ insights, openErrors }: Pick<ProjectSummary, 'insights' | 'openErrors'>) {
  const rest = insights.length - CHIPS
  return (
    <ul className="mt-4 flex flex-wrap gap-2">
      {insights.slice(0, CHIPS).map(({ deploy, route }) => (
        <li key={`${deploy.id} ${route.routeId}`}>
          <ToneBadge tone="critical">
            {route.method} {route.path} {describeChange(route)}
          </ToneBadge>
        </li>
      ))}
      {rest > 0 && (
        <li>
          <ToneBadge tone="critical">{count(rest, 'more route')}</ToneBadge>
        </li>
      )}
      <li>
        <ToneBadge tone={openErrors ? 'warn' : 'good'}>
          {openErrors ? count(openErrors, 'open error') : 'No open errors'}
        </ToneBadge>
      </li>
    </ul>
  )
}

const Figure = ({ label, value }: { label: string; value: string }) => (
  <div>
    <dt className="text-[13px] text-muted-foreground">{label}</dt>
    <dd className="text-lg font-semibold">{value}</dd>
  </div>
)
