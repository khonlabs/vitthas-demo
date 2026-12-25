import { useQuery } from '@tanstack/react-query'
import {
  AlertConditionSchema,
  AlertInputSchema,
  type AlertMetric,
  AlertMetricSchema,
} from '@vitthas/contracts'
import { type ChangeEvent, type FormEvent, type ReactNode, useId, useState } from 'react'
import { RouteSelect } from '~/components/route-select'
import { Segmented } from '~/components/segmented'
import { Stale } from '~/components/states'
import { Button } from '~/components/ui/button'
import { Field, FieldError, FieldLabel } from '~/components/ui/field'
import { Input } from '~/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from '~/components/ui/input-group'
import { SheetFooter } from '~/components/ui/sheet'
import { useDebounced } from '~/hooks/use-debounced'
import { minutes } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useProject, useScope } from '~/lib/scope'
import { METRICS } from './metrics'
import { RuleChart } from './rule-chart'
import { useCreateAlert } from './use-alert-mutations'

const WINDOWS = [15, 30, 60] as const

const INITIAL = {
  name: '',
  metric: 'p95' as AlertMetric,
  routeId: null as string | null,
  threshold: String(METRICS.p95.suggested),
  windowMinutes: 15,
  channel: 'webhook' as 'webhook' | 'email',
  target: '',
}

type Form = typeof INITIAL

/** ช่องที่พิมพ์ผิดได้ เรียงตามลำดับในฟอร์ม */
const TYPED = ['name', 'threshold', 'target'] as const

const toInput = (form: Form) => ({
  ...form,
  threshold: form.threshold === '' ? undefined : Number(form.threshold),
})

export function CreateAlertForm({ onDone }: { onDone: () => void }) {
  const id = useId()
  const [form, setForm] = useState(INITIAL)
  const [submitted, setSubmitted] = useState(false)
  const create = useCreateAlert(onDone)
  const { routes } = useProject()

  const parsed = AlertInputSchema.safeParse(toInput(form))
  const problem = (field: keyof Form) => parsed.error?.issues.find((i) => i.path[0] === field)?.message
  const issue = (field: keyof Form) => (submitted ? problem(field) : undefined)
  const inputProps = (field: (typeof TYPED)[number]) => ({
    id: `${id}-${field}`,
    value: form[field],
    'aria-required': true,
    'aria-invalid': !!issue(field),
    'aria-describedby': issue(field) && `${id}-${field}-error`,
    onChange: (e: ChangeEvent<HTMLInputElement>) => set({ [field]: e.target.value }),
  })
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }))
  const metric = METRICS[form.metric]

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    if (parsed.success) return create.mutate(parsed.data)
    const first = TYPED.find(problem)
    if (first) document.getElementById(`${id}-${first}`)?.focus()
  }
  return (
    <form noValidate onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 space-y-5 overflow-y-auto px-5 pb-5">
        <Preview form={form} />
        <FormField label="ชื่อกฎ" htmlFor={`${id}-name`} error={issue('name')}>
          <Input {...inputProps('name')} className="h-9" placeholder="เช่น หน้าสินค้าช้า" />
        </FormField>
        <FormField label="เฝ้าดู">
          <Segmented
            label="ค่าที่เฝ้าดู"
            value={form.metric}
            onChange={(next) => set({ metric: next, threshold: String(METRICS[next].suggested) })}
            options={AlertMetricSchema.options.map((value) => ({ value, label: METRICS[value].label }))}
          />
        </FormField>
        <FormField label="Route" htmlFor={`${id}-route`}>
          <RouteSelect
            id={`${id}-route`}
            routes={routes}
            className="w-full"
            value={form.routeId}
            onChange={(routeId) => set({ routeId })}
          />
        </FormField>
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField label={metric.input} htmlFor={`${id}-threshold`} error={issue('threshold')}>
            <InputGroup className="h-9">
              <InputGroupInput {...inputProps('threshold')} type="number" inputMode="decimal" />
              <InputGroupAddon align="inline-end">
                <InputGroupText>{metric.unit}</InputGroupText>
              </InputGroupAddon>
            </InputGroup>
          </FormField>
          <FormField label="ในช่วง">
            <Segmented
              label="ความยาวช่วง"
              value={String(form.windowMinutes)}
              onChange={(v) => set({ windowMinutes: Number(v) })}
              options={WINDOWS.map((m) => ({ value: String(m), label: minutes(m) }))}
              className="[&_button]:px-1!"
            />
          </FormField>
        </div>
        <FormField label="ส่งผ่าน">
          <Segmented
            label="ช่องทาง"
            value={form.channel}
            onChange={(channel) => set({ channel, target: '' })}
            options={[
              { value: 'webhook', label: 'Webhook' },
              { value: 'email', label: 'อีเมล' },
            ]}
          />
        </FormField>
        <FormField
          label={form.channel === 'email' ? 'อีเมลผู้รับ' : 'Webhook URL'}
          htmlFor={`${id}-target`}
          error={issue('target')}
        >
          <Input
            {...inputProps('target')}
            className="h-9"
            type={form.channel === 'email' ? 'email' : 'url'}
            placeholder={form.channel === 'email' ? 'dev@example.com' : 'https://example.com/hook'}
          />
        </FormField>
      </div>
      <SheetFooter className="flex-row justify-end border-t px-5">
        <Button type="button" variant="ghost" size="lg" onClick={onDone}>
          ยกเลิก
        </Button>
        <Button type="submit" size="lg" disabled={create.isPending}>
          สร้างกฎ
        </Button>
      </SheetFooter>
    </form>
  )
}

/** ลองกฎกับข้อมูลจริงย้อนหลังระหว่างกรอก จะได้รู้ก่อนสร้างว่าเกณฑ์นี้เตือนบ่อยแค่ไหน */
function Preview({ form }: { form: Form }) {
  const { project } = useScope()
  const settled = useDebounced(form)
  const condition = AlertConditionSchema.safeParse(toInput(settled)).data
  const { data, isPlaceholderData } = useQuery({
    ...queries.alertPreview(project, condition),
    throwOnError: false,
  })
  const count = data?.incidents.length ?? 0
  return (
    <div className="rounded-xl bg-muted p-4 [--card:var(--muted)]">
      <p aria-live="polite" className="font-semibold">
        {!condition || !data
          ? 'กรอกเกณฑ์เพื่อดูผลย้อนหลัง'
          : count
            ? `ถ้ามีกฎนี้ จะแจ้งเตือน ${count} ครั้งใน 24 ชั่วโมงที่ผ่านมา`
            : 'ถ้ามีกฎนี้ จะไม่แจ้งเตือนเลยใน 24 ชั่วโมงที่ผ่านมา'}
      </p>
      <div className="mt-2 h-[116px]">
        {condition && data && (
          <Stale active={isPlaceholderData}>
            <RuleChart rule={data.condition} series={data.series} />
          </Stale>
        )}
      </div>
    </div>
  )
}

type FormFieldProps = { label: string; htmlFor?: string; error?: string; children: ReactNode }

function FormField({ label, htmlFor, error, children }: FormFieldProps) {
  return (
    <Field data-invalid={!!error} className="gap-1.5">
      <FieldLabel htmlFor={htmlFor}>{label}</FieldLabel>
      {children}
      {error && <FieldError id={`${htmlFor}-error`}>{error}</FieldError>}
    </Field>
  )
}
