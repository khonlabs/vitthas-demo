import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { useSearch } from '@tanstack/react-router'
import { type CreatedProject, CreateProjectInputSchema, type Organization } from '@vitthas/contracts'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { BackLink, PageHeader, TextLink } from '~/components/page'
import { api } from '~/lib/api'
import { queries } from '~/lib/queries'
import { useOrganizations, useProjectsIn } from '~/lib/scope'
import { FirstConnection } from './first-connection'
import { TrySample } from './try-sample'

export function NewProjectPage() {
  const { organization: chosen } = useSearch({ from: '/_focus/projects/new' })
  // loader ของหน้านี้รับรองแล้วว่าเป็นองค์กรที่มีอยู่จริง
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
              โปรเจกต์ใน {organization.name}
            </BackLink>
          )
        }
        title={isFirst ? 'สร้างโปรเจกต์แรก' : 'สร้างโปรเจกต์'}
        note="หนึ่งโปรเจกต์รวมทุกบริการที่ทำงานด้วยกัน trace จึงต่อกันข้ามบริการได้"
      />
      <form.AppForm>
        <form.FormBody error={error} className="space-y-5">
          <form.AppField name="name">
            {(field) => (
              <field.TextField label="ชื่อโปรเจกต์" placeholder="เช่น ร้านค้าออนไลน์" autoComplete="off" autoFocus />
            )}
          </form.AppField>
          <form.SubmitButton>สร้างโปรเจกต์</form.SubmitButton>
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
        title={`เชื่อมแอปกับ ${project.name}`}
        note={
          <>
            เลือกเฟรมเวิร์กของแอป แล้วทำตามทีละขั้น หรือ{' '}
            <TextLink to="/" search={{ project: project.slug }}>
              กลับมาทำภายหลัง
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
