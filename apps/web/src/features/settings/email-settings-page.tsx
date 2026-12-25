import { useStore } from '@tanstack/react-form'
import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { type EmailSettings, type SmtpSettings, SmtpSettingsSchema } from '@vitthas/contracts'
import { toast } from 'sonner'
import { ConfirmButton } from '~/components/confirm-button'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { PageHeader, Section } from '~/components/page'
import { SendTest } from '~/components/send-test'
import { api } from '~/lib/api'
import { queries } from '~/lib/queries'
import { useCurrentUser } from '~/lib/session'

const EMPTY: SmtpSettings = { host: '', port: 587, username: '', password: '', from: '' }

export function EmailSettingsPage() {
  const { saved } = useSuspenseQuery(queries.emailSettings()).data
  return (
    <>
      <PageHeader
        title="Email"
        note="The server that sends alert emails. Every organization on this installation shares it."
      />
      <div className="space-y-14">
        <SmtpForm saved={saved} />
        {saved && <TurnOffEmail />}
      </div>
    </>
  )
}

/** The alert rule form also needs to know whether email works yet. */
function useRefreshEmail() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries(queries.emailSettings()),
      queryClient.invalidateQueries({ queryKey: ['alerts'] }),
    ])
}

function SmtpForm({ saved }: { saved: EmailSettings | null }) {
  const { email } = useCurrentUser()
  const refresh = useRefreshEmail()
  const save = useMutation({
    mutationFn: api.saveEmailSettings,
    onSuccess: async () => {
      await refresh()
      toast.success('Email settings saved')
    },
  })
  const { hasPassword = false, ...visible } = saved ?? {}
  const form = useAppForm({
    defaultValues: { ...EMPTY, ...visible },
    validationLogic: validateOnSubmit,
    validators: { onDynamic: SmtpSettingsSchema },
    onSubmit: ({ value, formApi }) =>
      save.mutateAsync(value).then(
        () => formApi.reset({ ...value, password: '' }),
        () => {},
      ),
  })
  const values = useStore(form.store, (state) => state.values)
  const smtp = SmtpSettingsSchema.safeParse(values).data
  return (
    <form.AppForm>
      <form.FormBody error={save.error} className="space-y-5">
        <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_9rem]">
          <form.AppField name="host">
            {(field) => (
              <field.TextField
                label="SMTP server"
                placeholder="smtp.example.com"
                autoComplete="off"
                spellCheck={false}
              />
            )}
          </form.AppField>
          <form.AppField name="port">
            {(field) => <field.NumberField label="Port" inputMode="numeric" min={1} max={65535} />}
          </form.AppField>
        </div>
        <form.AppField name="username">
          {(field) => (
            <field.TextField
              label="Username"
              autoComplete="off"
              spellCheck={false}
              hint="Leave empty if the server doesn't need a sign-in."
            />
          )}
        </form.AppField>
        <form.AppField name="password">
          {(field) => (
            <field.TextField
              label="Password"
              type="password"
              autoComplete="new-password"
              hint={
                hasPassword
                  ? 'Leave empty to keep the saved password.'
                  : 'Gmail needs an app password, not your account password.'
              }
            />
          )}
        </form.AppField>
        <form.AppField name="from">
          {(field) => (
            <field.TextField
              label="Sender"
              type="email"
              autoComplete="off"
              placeholder="alerts@example.com"
              hint="Most providers only accept a verified address."
            />
          )}
        </form.AppField>
        <div className="flex flex-wrap items-center gap-3">
          <form.SubmitButton className="w-auto px-5">Save</form.SubmitButton>
          <SendTest
            key={JSON.stringify(values)}
            send={smtp && (() => api.testEmailSettings(smtp))}
            sent={`Sent to ${email}. If it isn't there, check your spam folder.`}
          />
        </div>
      </form.FormBody>
    </form.AppForm>
  )
}

function TurnOffEmail() {
  const refresh = useRefreshEmail()
  const remove = useMutation({
    mutationFn: api.removeEmailSettings,
    onSuccess: async () => {
      await refresh()
      toast.success('Email turned off')
    },
    onError: (error) => toast.error(error.message),
  })
  return (
    <Section
      title="Turn off email"
      note="Deletes these settings and the saved password. Rules that send email won't reach anyone until you set it up again."
    >
      <ConfirmButton
        variant="destructive"
        size="lg"
        disabled={remove.isPending}
        title="Turn off email?"
        description="Email alerts in every organization will stop arriving until you set it up again."
        action="Turn off email"
        onConfirm={() => remove.mutate()}
      >
        Turn off email
      </ConfirmButton>
    </Section>
  )
}
