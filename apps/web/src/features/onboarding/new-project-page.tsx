import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { useSearch } from '@tanstack/react-router'
import { type CreatedProject, CreateProjectInputSchema, type Organization } from '@vitthas/contracts'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { BackLink, PageHeader, TextLink } from '~/components/page'
import { TrySample } from '~/features/projects/try-sample'
import { api } from '~/lib/api'
import { queries } from '~/lib/queries'
import { useOrganizations, useProjectsIn } from '~/lib/scope'
import { FirstConnection } from './first-connection'

export function NewProjectPage() {
  const { organization: chosen } = useSearch({ from: '/_focus/projects/new' })
  // This page's loader made sure the organization exists
  const organization = useOrganizations().find(({ id }) => id === chosen)!
  const queryClient = useQueryClient()
  const create = useMutation({
    mutationFn: async (input: { name: string }) => {
      const project = await api.createProject(organization.id, input)
      await Promise.all([
        queryClient.invalidateQueries(queries.projects()),
        queryClient.invalidateQueries({ queryKey: ['project-summaries', organization.id] }),
        queryClient.ensureQueryData(queries.connection(project.slug)),
      ])
      return project
    },
  })
  return create.data ? (
    <Connect organization={organization} project={create.data} />
  ) : (
    <NameForm organization={organization} error={create.error} onSubmit={create.mutateAsync} />
  )
}

type NameFormProps = {
  organization: Organization
  error: Error | null
  onSubmit: (input: { name: string }) => Promise<unknown>
}

function NameForm({ organization, error, onSubmit }: NameFormProps) {
  const projects = useProjectsIn(organization.id)
  const isFirst = projects.every((project) => project.sample)
  const form = useAppForm({
    defaultValues: { name: '' },
    validationLogic: validateOnSubmit,
    validators: { onDynamic: CreateProjectInputSchema },
    onSubmit: ({ value }) => onSubmit(value).catch(() => {}),
  })
  return (
    <div className="mx-auto w-full max-w-sm">
      <PageHeader
        back={
          projects.length > 0 && (
            <BackLink to="/projects" search={{ organization: organization.id }}>
              New project in {organization.name}
            </BackLink>
          )
        }
        title={isFirst ? 'Create your first project' : 'Create project'}
        note="Put all services that work together in one project, so traces can follow a request across them."
      />
      <form.AppForm>
        <form.FormBody error={error} className="space-y-5">
          <form.AppField name="name">
            {(field) => (
              <field.TextField label="Project name" placeholder="Online store" autoComplete="off" autoFocus />
            )}
          </form.AppField>
          <form.SubmitButton>Create project</form.SubmitButton>
        </form.FormBody>
      </form.AppForm>
      <TrySample organizationId={organization.id} />
    </div>
  )
}

type ConnectProps = { organization: Organization; project: CreatedProject }

function Connect({ organization, project }: ConnectProps) {
  const { data } = useSuspenseQuery(queries.connection(project.slug))
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader
        title={`Connect your app to ${project.name}`}
        note={
          <>
            Pick your app's framework and follow the steps, or{' '}
            <TextLink to="/" search={{ project: project.slug }}>
              do this later
            </TextLink>
          </>
        }
      />
      <FirstConnection
        organizationId={organization.id}
        project={project.slug}
        endpoint={data.endpoint}
        apiKey={project.apiKey.secret}
      />
    </div>
  )
}
