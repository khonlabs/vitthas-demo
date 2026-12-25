import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import {
  type AiProvider,
  type AiSettingView,
  type SaveAiSettingInput,
  SaveAiSettingInputSchema,
} from '@vitthas/contracts'
import { ExternalLink } from 'lucide-react'
import { useId } from 'react'
import { toast } from 'sonner'
import { ToneBadge } from '~/components/badges'
import { ConfirmButton } from '~/components/confirm-button'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { PageHeader, Section } from '~/components/page'
import { Field, FieldLabel } from '~/components/ui/field'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select'
import { AI_PROVIDERS } from '~/lib/ai-providers'
import { api } from '~/lib/api'
import { queries } from '~/lib/queries'
import { useOrganization } from '~/lib/scope'

const PROVIDERS = Object.keys(AI_PROVIDERS) as AiProvider[]

/** The issue page shows what is connected, so it has to reload too */
function useConnectionChange(organizationId: string) {
  const client = useQueryClient()
  return () =>
    Promise.all([
      client.invalidateQueries(queries.aiSetting(organizationId)),
      client.invalidateQueries({ queryKey: ['explanation'] }),
    ])
}

export function AiSettingsPage() {
  const { id, name } = useOrganization()
  const { connected } = useSuspenseQuery(queries.aiSetting(id)).data
  return (
    // A key typed halfway belongs to the previous organization
    <div key={id}>
      <PageHeader
        title="AI"
        note={`Let AI summarize the cause of an issue in ${name} from the measured evidence. It uses your own API key, which other organizations can't see or use. Everything else works without it.`}
      />
      <div className="space-y-14">
        {connected && <Connected organizationId={id} setting={connected} />}
        <Connect key={connected?.provider} organizationId={id} connected={connected} />
        <Section
          title="What is sent"
          note="Only when someone asks for an explanation, and only the evidence of that issue."
        >
          <dl className="grid gap-x-10 gap-y-5 sm:grid-cols-2">
            <div>
              <dt className="font-medium">Sent</dt>
              <dd className="mt-1 text-muted-foreground">
                Route and service names, measurements, file and function names, commit messages, queries, and
                error messages without emails, IPs and numbers of 6 or more digits. If your app writes a
                person's name in an error message, that name is sent too.
              </dd>
            </div>
            <div>
              <dt className="font-medium">Not sent</dt>
              <dd className="mt-1 text-muted-foreground">
                Whole traces, values in queries, your source code, the name of who deployed, and project API
                keys.
              </dd>
            </div>
          </dl>
        </Section>
      </div>
    </div>
  )
}

type ConnectedProps = { organizationId: string; setting: AiSettingView }

function Connected({ organizationId, setting: { provider, model, baseUrl } }: ConnectedProps) {
  const changed = useConnectionChange(organizationId)
  const remove = useMutation({
    mutationFn: () => api.removeAiSetting(organizationId),
    onSuccess: async () => {
      await changed()
      toast.success('Disconnected')
    },
    onError: (error) => toast.error(error.message),
  })
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-5">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
          {AI_PROVIDERS[provider].label} <ToneBadge tone="good">Connected</ToneBadge>
        </p>
        <p className="mt-1 font-mono text-[13px] break-all text-muted-foreground">
          {model} {baseUrl}
        </p>
      </div>
      <ConfirmButton
        variant="outline"
        size="lg"
        disabled={remove.isPending}
        title="Disconnect AI?"
        description="The saved API key is deleted. Existing explanations stay readable, but you can't ask for new ones until you connect again."
        action="Disconnect"
        onConfirm={() => remove.mutate()}
      >
        Disconnect
      </ConfirmButton>
    </div>
  )
}

/** Going back to the connected provider restores the saved values. Other providers get the suggested ones. */
function valuesFor(provider: AiProvider, connected: AiSettingView | null): SaveAiSettingInput {
  const { model, baseUrl } = AI_PROVIDERS[provider]
  return connected?.provider === provider
    ? { provider, model: connected.model, baseUrl: connected.baseUrl ?? '', apiKey: '' }
    : { provider, model, baseUrl, apiKey: '' }
}

type ConnectProps = { organizationId: string; connected: AiSettingView | null }

function Connect({ organizationId, connected }: ConnectProps) {
  const changed = useConnectionChange(organizationId)
  const save = useMutation({
    mutationFn: (input: SaveAiSettingInput) => api.saveAiSetting(organizationId, input),
    onSuccess: async () => {
      await changed()
      form.setFieldValue('apiKey', '')
      toast.success('Connected. Open an issue to ask for an explanation.')
    },
  })
  const form = useAppForm({
    defaultValues: valuesFor(connected?.provider ?? 'anthropic', connected),
    validationLogic: validateOnSubmit,
    validators: { onDynamic: SaveAiSettingInputSchema },
    onSubmit: ({ value }) => save.mutateAsync(value).catch(() => {}),
  })
  const providerId = useId()
  return (
    <Section
      title={connected ? 'Change connection' : 'Connect a provider'}
      note="We make one real call before saving. The key is stored encrypted and never shown again."
    >
      <form.AppForm>
        <form.FormBody error={save.error} className="space-y-5">
          <form.AppField name="provider">
            {(field) => (
              <Field className="gap-1.5">
                <FieldLabel htmlFor={providerId}>Provider</FieldLabel>
                <Select
                  value={field.state.value}
                  onValueChange={(next) => {
                    save.reset()
                    form.reset(valuesFor(next as AiProvider, connected), { keepDefaultValues: true })
                  }}
                >
                  <SelectTrigger id={providerId} className="h-10! w-full">
                    <SelectValue>{AI_PROVIDERS[field.state.value].label}</SelectValue>
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    {PROVIDERS.map((provider) => (
                      <SelectItem key={provider} value={provider} className="h-9">
                        {AI_PROVIDERS[provider].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
          </form.AppField>
          <form.Subscribe selector={(state) => state.values.provider}>
            {(provider) => {
              const { keyPage, label } = AI_PROVIDERS[provider]
              const keepsKey = connected?.provider === provider && connected.hasApiKey
              return (
                <>
                  {provider === 'compatible' && (
                    <form.AppField name="baseUrl">
                      {(field) => (
                        <field.TextField
                          label="Server address"
                          autoComplete="off"
                          hint={`Works with any server that has an OpenAI-style API. For Ollama on the same machine as Vitthas, use ${AI_PROVIDERS.compatible.baseUrl}`}
                        />
                      )}
                    </form.AppField>
                  )}
                  <form.AppField name="apiKey">
                    {(field) => (
                      <field.TextField
                        type="password"
                        label="API key"
                        autoComplete="off"
                        placeholder={keepsKey ? 'Leave empty to keep the current key' : undefined}
                        hint={
                          keyPage ? (
                            <a
                              href={keyPage}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1"
                            >
                              Create a key for {label} <ExternalLink className="size-3.5" aria-hidden />
                            </a>
                          ) : (
                            !keepsKey && "Leave empty if your server doesn't need one"
                          )
                        }
                      />
                    )}
                  </form.AppField>
                  <form.AppField name="model">
                    {(field) => (
                      <field.TextField
                        label="Model"
                        autoComplete="off"
                        spellCheck={false}
                        placeholder={provider === 'compatible' ? 'e.g. qwen3:8b' : undefined}
                        hint={
                          provider === 'compatible'
                            ? 'The name of a model you have installed. Small models explain in less depth than large ones.'
                            : `To use another ${label} model, enter its name from the provider's documentation.`
                        }
                      />
                    )}
                  </form.AppField>
                </>
              )
            }}
          </form.Subscribe>
          <form.SubmitButton className="w-auto px-5">
            {save.isPending ? 'Testing connection…' : 'Test and save'}
          </form.SubmitButton>
        </form.FormBody>
      </form.AppForm>
    </Section>
  )
}
