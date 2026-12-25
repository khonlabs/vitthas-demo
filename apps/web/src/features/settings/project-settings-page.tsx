import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type Project, RenameProjectInputSchema } from '@vitthas/contracts'
import { toast } from 'sonner'
import { ConfirmButton } from '~/components/confirm-button'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { PageHeader, Section } from '~/components/page'
import { api } from '~/lib/api'
import { queries } from '~/lib/queries'
import { useProject } from '~/lib/scope'
import { useCurrentUser } from '~/lib/session'

export function ProjectSettingsPage() {
  const project = useProject()
  const { role } = useCurrentUser()
  return (
    // ชื่อที่พิมพ์ค้างไว้เป็นของโปรเจกต์เดิม
    <div key={project.id}>
      <PageHeader title="โปรเจกต์นี้" note="ชื่อที่ทีมเห็น และการลบโปรเจกต์" />
      <div className="space-y-14">
        <RenameProject project={project} />
        {(role === 'owner' || project.isSample) && <DeleteProject project={project} />}
      </div>
    </div>
  )
}

function RenameProject({ project }: { project: Project }) {
  const queryClient = useQueryClient()
  const rename = useMutation({
    mutationFn: (input: { name: string }) => api.renameProject(project.slug, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries(queries.projects())
      toast.success('บันทึกชื่อแล้ว')
    },
  })
  const form = useAppForm({
    defaultValues: { name: project.name },
    validationLogic: validateOnSubmit,
    validators: { onDynamic: RenameProjectInputSchema },
    onSubmit: ({ value }) => rename.mutateAsync(value).catch(() => {}),
  })
  return (
    <Section title="ชื่อโปรเจกต์">
      <form.AppForm>
        <form.FormBody error={rename.error} className="space-y-5">
          <form.AppField name="name">
            {(field) => (
              <field.TextField
                label="ชื่อ"
                autoComplete="off"
                hint={`ที่อยู่ในลิงก์ยังเป็น ${project.slug} ลิงก์ที่แชร์ไปแล้วจึงใช้ได้เหมือนเดิม`}
              />
            )}
          </form.AppField>
          <form.SubmitButton className="w-auto px-5">บันทึก</form.SubmitButton>
        </form.FormBody>
      </form.AppForm>
    </Section>
  )
}

function DeleteProject({ project }: { project: Project }) {
  const remove = useMutation({
    mutationFn: () => api.deleteProject(project.slug),
    // โหลดใหม่ทั้งหน้า ข้อมูลของโปรเจกต์ที่ลบจะได้ไม่ค้างอยู่ในหน่วยความจำ
    onSuccess: () => window.location.assign('/'),
    onError: (error) => toast.error(error.message),
  })
  return (
    <Section
      title="ลบโปรเจกต์"
      note="API key กฎแจ้งเตือน ปัญหา และ trace ทั้งหมดของโปรเจกต์นี้หายไปถาวร แอปที่ยังส่งข้อมูลอยู่จะถูกปฏิเสธ"
    >
      <ConfirmButton
        variant="destructive"
        size="lg"
        disabled={remove.isPending}
        title={`ลบ ${project.name} หรือไม่`}
        description="ข้อมูลทั้งหมดของโปรเจกต์นี้จะหายไปและกู้คืนไม่ได้"
        action="ลบโปรเจกต์"
        typeToConfirm={project.isSample ? undefined : project.name}
        onConfirm={() => remove.mutate()}
      >
        ลบโปรเจกต์
      </ConfirmButton>
    </Section>
  )
}
