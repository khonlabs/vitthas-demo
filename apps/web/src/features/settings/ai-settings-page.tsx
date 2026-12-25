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

/** หน้าปัญหาบอกว่าเชื่อมต่อกับอะไรอยู่ จึงต้องโหลดใหม่ด้วย */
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
        note={`Let AI explain issues in ${name} from the evidence Vitthas measured. It uses your own API key, which other organizations can't see or use. Everything else works without it.`}
      />
      <div className="space-y-14">
        {connected && <Connected organizationId={id} setting={connected} />}
        <Connect key={connected?.provider} organizationId={id} connected={connected} />
        <Section title="ข้อมูลที่ส่งออกไป" note="ส่งเมื่อมีคนกดขอคำอธิบายเท่านั้น และส่งเฉพาะหลักฐานของปัญหานั้น">
          <dl className="grid gap-x-10 gap-y-5 sm:grid-cols-2">
            <div>
              <dt className="font-medium">ส่ง</dt>
              <dd className="mt-1 text-muted-foreground">
                ชื่อ route และบริการ ค่าที่วัดได้ ชื่อไฟล์และฟังก์ชัน ข้อความ commit รวมถึง query และข้อความผิดพลาดที่ตัดอีเมล IP
                และเลขตั้งแต่ 6 หลักออกแล้ว ถ้าแอปเขียนชื่อคนลงในข้อความผิดพลาดตรง ๆ ชื่อนั้นจะถูกส่งไปด้วย
              </dd>
            </div>
            <div>
              <dt className="font-medium">ไม่ส่ง</dt>
              <dd className="mt-1 text-muted-foreground">
                trace ทั้งเส้น ค่าใน query โค้ดในไฟล์ ชื่อคนที่ deploy และ API key ของโปรเจกต์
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
      toast.success('ยกเลิกการเชื่อมต่อแล้ว')
    },
    onError: (error) => toast.error(error.message),
  })
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border p-5">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
          {AI_PROVIDERS[provider].label} <ToneBadge tone="good">เชื่อมต่ออยู่</ToneBadge>
        </p>
        <p className="mt-1 font-mono text-[13px] break-all text-muted-foreground">
          {model} {baseUrl}
        </p>
      </div>
      <ConfirmButton
        variant="outline"
        size="lg"
        disabled={remove.isPending}
        title="ยกเลิกการเชื่อมต่อ AI หรือไม่"
        description="ระบบลบ API key ที่เก็บไว้ คำอธิบายที่มีอยู่แล้วยังอ่านได้ แต่ขอใหม่ไม่ได้จนกว่าจะเชื่อมต่ออีกครั้ง"
        action="ยกเลิกการเชื่อมต่อ"
        onConfirm={() => remove.mutate()}
      >
        ยกเลิกการเชื่อมต่อ
      </ConfirmButton>
    </div>
  )
}

/** กลับไปที่ผู้ให้บริการที่เชื่อมต่ออยู่ได้ค่าที่บันทึกไว้ ผู้ให้บริการอื่นได้ค่าที่แนะนำ */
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
      toast.success('เชื่อมต่อแล้ว เปิดปัญหาแล้วกดขอคำอธิบายได้เลย')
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
      title={connected ? 'เปลี่ยนการเชื่อมต่อ' : 'เชื่อมต่อผู้ให้บริการ'}
      note="ระบบลองเรียกจริงหนึ่งครั้งก่อนบันทึก และเก็บ key แบบเข้ารหัสโดยไม่แสดงให้เห็นอีก"
    >
      <form.AppForm>
        <form.FormBody error={save.error} className="space-y-5">
          <form.AppField name="provider">
            {(field) => (
              <Field className="gap-1.5">
                <FieldLabel htmlFor={providerId}>ผู้ให้บริการ</FieldLabel>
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
                          label="ที่อยู่ของเซิร์ฟเวอร์"
                          autoComplete="off"
                          hint={`ใช้ได้กับทุกเซิร์ฟเวอร์ที่มี API แบบ OpenAI ถ้ารัน Ollama บนเครื่องเดียวกับ Vitthas ใช้ ${AI_PROVIDERS.compatible.baseUrl}`}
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
                        placeholder={keepsKey ? 'เว้นว่างไว้เพื่อใช้ key เดิม' : undefined}
                        hint={
                          keyPage ? (
                            <a
                              href={keyPage}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1"
                            >
                              สร้าง key ของ {label} <ExternalLink className="size-3.5" aria-hidden />
                            </a>
                          ) : (
                            'เว้นว่างได้ถ้าเซิร์ฟเวอร์ของคุณไม่ต้องใช้'
                          )
                        }
                      />
                    )}
                  </form.AppField>
                  <form.AppField name="model">
                    {(field) => (
                      <field.TextField
                        label="โมเดล"
                        autoComplete="off"
                        spellCheck={false}
                        placeholder={provider === 'compatible' ? 'เช่น qwen3:8b' : undefined}
                        hint={
                          provider === 'compatible'
                            ? 'ชื่อโมเดลที่ติดตั้งไว้ โมเดลเล็กสรุปได้ไม่ลึกเท่าโมเดลใหญ่'
                            : `ใช้รุ่นอื่นของ ${label} ได้ โดยใส่ชื่อตามเอกสารของผู้ให้บริการ`
                        }
                      />
                    )}
                  </form.AppField>
                </>
              )
            }}
          </form.Subscribe>
          <form.SubmitButton className="w-auto px-5">
            {save.isPending ? 'กำลังลองเชื่อมต่อ' : 'ลองเชื่อมต่อแล้วบันทึก'}
          </form.SubmitButton>
        </form.FormBody>
      </form.AppForm>
    </Section>
  )
}
