import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type ApiKey, CreateApiKeyInputSchema, type CreatedApiKey } from '@vitthas/contracts'
import { Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Ago } from '~/components/ago'
import { ConfirmButton } from '~/components/confirm-button'
import { CopyButton } from '~/components/copy-button'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { List, Section } from '~/components/page'
import { api } from '~/lib/api'
import { day } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useCreateApiKey } from './use-create-api-key'

type ApiKeysProps = {
  project: string
  keys: ApiKey[]
  /** The key just created. Its full value stays visible until the user leaves this page. */
  created?: CreatedApiKey
  onCreated: (key: CreatedApiKey) => void
}

export function ApiKeys({ project, keys, created, onCreated }: ApiKeysProps) {
  const queryClient = useQueryClient()
  const create = useCreateApiKey(project)
  const revoke = useMutation({
    mutationFn: (key: ApiKey) => api.revokeApiKey(project, key.id),
    onSuccess: async (_, key) => {
      await queryClient.invalidateQueries(queries.connection(project))
      toast.success(`Revoked ${key.name}`)
    },
    onError: (error) => toast.error(error.message),
  })
  const form = useAppForm({
    defaultValues: { name: '' },
    validationLogic: validateOnSubmit,
    validators: { onDynamic: CreateApiKeyInputSchema },
    onSubmit: ({ value, formApi }) =>
      create.mutateAsync(value).then(
        (key) => {
          onCreated(key)
          formApi.reset()
        },
        () => {},
      ),
  })
  return (
    <Section
      title="API keys"
      note="Use a separate key for each place, so you can revoke one without touching the others."
    >
      {created && (
        <div role="status" className="mb-4 rounded-xl border border-primary bg-accent/40 p-4">
          <p className="font-medium">Copy {created.name} now. It is only shown once.</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate font-mono text-[13px]">{created.secret}</code>
            <CopyButton text={created.secret} />
          </div>
        </div>
      )}
      {keys.length > 0 && (
        <List className="mb-5">
          {keys.map((key) => (
            <li key={key.id} className="flex items-center gap-4 py-3 pr-2 pl-4">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{key.name}</p>
                <p className="text-[13px] text-muted-foreground">
                  <span className="font-mono">{key.prefix}…</span>{' '}
                  {key.lastUsedAt ? (
                    <>
                      Last used <Ago ts={key.lastUsedAt} />
                    </>
                  ) : (
                    `Created on ${day(key.createdAt)}, never used`
                  )}
                </p>
              </div>
              <ConfirmButton
                variant="ghost"
                size="icon-lg"
                aria-label={`Revoke ${key.name}`}
                title={`Revoke ${key.name}?`}
                description="Apps with this key will stop being able to send traces within 30 seconds. A revoked key can't be used again."
                action="Revoke key"
                onConfirm={() => revoke.mutate(key)}
              >
                <Trash2 aria-hidden />
              </ConfirmButton>
            </li>
          ))}
        </List>
      )}
      <form.AppForm>
        <form.FormBody error={create.error} className="flex flex-wrap items-end gap-3">
          <div className="min-w-48 flex-1">
            <form.AppField name="name">
              {(field) => <field.TextField label="New key" placeholder="production" autoComplete="off" />}
            </form.AppField>
          </div>
          <form.SubmitButton className="w-auto px-5">Create</form.SubmitButton>
        </form.FormBody>
      </form.AppForm>
    </Section>
  )
}
