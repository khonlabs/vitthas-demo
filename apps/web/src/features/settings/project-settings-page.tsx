import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type Project, RenameProjectInputSchema } from '@vitthas/contracts'
import { toast } from 'sonner'
import { ConfirmButton } from '~/components/confirm-button'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { PageHeader, Section } from '~/components/page'
import { useDeleteProject } from '~/features/projects/use-delete-project'
import { api } from '~/lib/api'
import { queries } from '~/lib/queries'
import { useOrganization, useProject } from '~/lib/scope'
import { HealthChecks } from './health-checks'

export function ProjectSettingsPage() {
  const project = useProject()
  const { role } = useOrganization()
  return (
    // A half-typed name belongs to the previous project
    <div key={project.id}>
      <PageHeader title="This project" note="Its name, which requests count, and how to delete it." />
      <div className="space-y-14">
        <RenameProject project={project} />
        <HealthChecks project={project.slug} />
        {(role === 'owner' || project.sample) && <DeleteProject project={project} />}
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
      toast.success('Name saved')
    },
  })
  const form = useAppForm({
    defaultValues: { name: project.name },
    validationLogic: validateOnSubmit,
    validators: { onDynamic: RenameProjectInputSchema },
    onSubmit: ({ value }) => rename.mutateAsync(value).catch(() => {}),
  })
  return (
    <Section title="Project name">
      <form.AppForm>
        <form.FormBody error={rename.error} className="space-y-5">
          <form.AppField name="name">
            {(field) => (
              <field.TextField
                label="Name"
                autoComplete="off"
                hint={`Links keep using ${project.slug}, so the ones you have shared still work.`}
              />
            )}
          </form.AppField>
          <form.SubmitButton className="w-auto px-5">Save</form.SubmitButton>
        </form.FormBody>
      </form.AppForm>
    </Section>
  )
}

function DeleteProject({ project }: { project: Project }) {
  const remove = useDeleteProject(project)
  return (
    <Section
      title="Delete project"
      note="All of its API keys, alert rules, issues and traces are gone for good. Apps that still send data will be rejected."
    >
      <ConfirmButton
        variant="destructive"
        size="lg"
        disabled={remove.isPending}
        title={`Delete ${project.name}?`}
        description="All data in this project will be deleted. This can't be undone."
        action="Delete project"
        typeToConfirm={project.sample ? undefined : project.name}
        onConfirm={() => remove.mutate()}
      >
        Delete project
      </ConfirmButton>
    </Section>
  )
}
