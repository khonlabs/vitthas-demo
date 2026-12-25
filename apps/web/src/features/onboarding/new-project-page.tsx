import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { type CreatedProject, CreateProjectInputSchema } from '@vitthas/contracts'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { BackLink, PageHeader, TextLink } from '~/components/page'
import { api } from '~/lib/api'
import { queries } from '~/lib/queries'
import { useProjects } from '~/lib/scope'
import { ConnectGuide, Step } from './connect-guide'
import { FirstTrace } from './first-trace'

export function NewProjectPage() {
  const queryClient = useQueryClient()
  const create = useMutation({
    mutationFn: async (input: { name: string }) => {
      const project = await api.createProject(input)
      await Promise.all([
        queryClient.invalidateQueries(queries.projects()),
        queryClient.ensureQueryData(queries.connection(project.slug)),
      ])
      return project
    },
  })
  return create.data ? (
    <Connect project={create.data} />
  ) : (
    <NameForm error={create.error} onSubmit={create.mutateAsync} />
  )
}

type NameFormProps = { error: Error | null; onSubmit: (input: { name: string }) => Promise<unknown> }

function NameForm({ error, onSubmit }: NameFormProps) {
  const isFirst = useProjects().length === 0
  const form = useAppForm({
    defaultValues: { name: '' },
    validationLogic: validateOnSubmit,
    validators: { onDynamic: CreateProjectInputSchema },
    onSubmit: ({ value }) => onSubmit(value).catch(() => {}),
  })
  return (
    <div className="mx-auto w-full max-w-sm">
      <PageHeader
        back={!isFirst && <BackLink to="/projects">โปรเจกต์ทั้งหมด</BackLink>}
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
    </div>
  )
}

function Connect({ project }: { project: CreatedProject }) {
  const { data } = useSuspenseQuery(queries.connection(project.slug))
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader title={`เชื่อมแอปกับ ${project.name}`} note="ใช้ OpenTelemetry มาตรฐาน ไม่ต้องแก้โค้ดของแอป" />
      <ConnectGuide endpoint={data.endpoint} apiKey={project.apiKey.secret}>
        <Step title="เรียก API ของแอปหนึ่งครั้ง">
          <FirstTrace project={project.slug} />
        </Step>
      </ConnectGuide>
      <p className="mt-8 text-[13px] text-muted-foreground">
        ทำต่อภายหลังได้ คัดลอก API key ไว้ก่อน แล้ว{' '}
        <TextLink to="/" search={{ project: project.slug }}>
          ไปที่โปรเจกต์
        </TextLink>
      </p>
    </div>
  )
}
