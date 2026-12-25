import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type ApiKey, CreateApiKeyInputSchema, type CreatedApiKey } from '@vitthas/contracts'
import { Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { CopyButton } from '~/components/copy-button'
import { useAppForm, validateOnSubmit } from '~/components/form'
import { Section } from '~/components/page'
import { Button } from '~/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '~/components/ui/dialog'
import { api } from '~/lib/api'
import { ago, day } from '~/lib/format'
import { queries } from '~/lib/queries'

type ApiKeysProps = {
  project: string
  keys: ApiKey[]
  /** key ที่เพิ่งสร้าง ยังเห็นค่าเต็มได้จนกว่าจะออกจากหน้านี้ */
  created?: CreatedApiKey
  onCreated: (key: CreatedApiKey) => void
}

export function ApiKeys({ project, keys, created, onCreated }: ApiKeysProps) {
  const queryClient = useQueryClient()
  const refresh = () => queryClient.invalidateQueries(queries.connection(project))
  const create = useMutation({
    mutationFn: (input: { name: string }) => api.createApiKey(project, input),
    onSuccess: async (key) => {
      onCreated(key)
      form.reset()
      await refresh()
    },
  })
  const revoke = useMutation({
    mutationFn: (key: ApiKey) => api.revokeApiKey(project, key.id),
    onSuccess: async (_, key) => {
      await refresh()
      toast.success(`ยกเลิก ${key.name} แล้ว`)
    },
    onError: (error) => toast.error(error.message),
  })
  const form = useAppForm({
    defaultValues: { name: '' },
    validationLogic: validateOnSubmit,
    validators: { onDynamic: CreateApiKeyInputSchema },
    onSubmit: ({ value }) => create.mutateAsync(value).catch(() => {}),
  })
  return (
    <Section title="API key" note="แยก key ตามที่ใช้งาน จะได้ยกเลิกทีละที่โดยไม่กระทบที่อื่น">
      {created && (
        <div role="status" className="mb-4 rounded-xl border border-primary bg-accent/40 p-4">
          <p className="font-medium">คัดลอก {created.name} ไว้ตอนนี้ ระบบแสดงให้เห็นครั้งเดียว</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate font-mono text-[13px]">{created.secret}</code>
            <CopyButton text={created.secret} />
          </div>
        </div>
      )}
      {keys.length > 0 && (
        <ul className="mb-5 divide-y border-y">
          {keys.map((key) => (
            <li key={key.id} className="flex items-center gap-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{key.name}</p>
                <p className="text-[13px] text-muted-foreground">
                  <span className="font-mono">{key.prefix}…</span>{' '}
                  {key.lastUsedAt ? `ใช้ล่าสุด ${ago(key.lastUsedAt)}` : `สร้าง ${day(key.createdAt)} ยังไม่เคยใช้`}
                </p>
              </div>
              <RevokeButton apiKey={key} onConfirm={() => revoke.mutate(key)} />
            </li>
          ))}
        </ul>
      )}
      <form.AppForm>
        <form.FormBody error={create.error} className="flex flex-wrap items-end gap-3">
          <div className="min-w-48 flex-1">
            <form.AppField name="name">
              {(field) => (
                <field.TextField label="สร้าง key ใหม่" placeholder="เช่น production" autoComplete="off" />
              )}
            </form.AppField>
          </div>
          <form.SubmitButton className="w-auto px-5">สร้าง</form.SubmitButton>
        </form.FormBody>
      </form.AppForm>
    </Section>
  )
}

function RevokeButton({ apiKey, onConfirm }: { apiKey: ApiKey; onConfirm: () => void }) {
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="ghost" size="icon-lg" aria-label={`ยกเลิก ${apiKey.name}`} />}>
        <Trash2 aria-hidden />
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>ยกเลิก {apiKey.name} หรือไม่</DialogTitle>
          <DialogDescription>
            แอปที่ใช้ key นี้จะส่ง trace ไม่ได้ภายใน 30 วินาที และนำ key นี้กลับมาใช้อีกไม่ได้
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>เก็บไว้</DialogClose>
          <DialogClose render={<Button variant="destructive" onClick={onConfirm} />}>ยกเลิก key</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
