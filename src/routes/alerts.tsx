import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { Mail, Plus, Trash2, Webhook } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Badge, Button, Card, CardHead, cx, Empty, Loading, PageHead, Segmented } from '~/components/common'
import { api } from '~/lib/api'
import { dateTime, ms } from '~/lib/format'
import { queries } from '~/lib/queries'
import { ROUTES } from '~/mocks/fixtures'
import { AlertInputSchema, type AlertMetric, type AlertRule } from '~/schemas'

export const Route = createFileRoute('/alerts')({
  loader: ({ context }) => context.queryClient.ensureQueryData(queries.alerts()),
  head: () => ({ meta: [{ title: 'การแจ้งเตือน | Vitthas' }] }),
  component: Alerts,
})

const METRIC: Record<AlertMetric, { label: string; unit: string; show: (v: number) => string }> = {
  p95: { label: 'p95', unit: 'ms', show: ms },
  errorRate: { label: 'อัตราล้มเหลว', unit: '%', show: (v) => `${v.toFixed(v < 10 ? 1 : 0)}%` },
  newError: { label: 'ข้อผิดพลาดใหม่', unit: 'ชนิด', show: (v) => `${v} ชนิด` },
}

const routeName = (id: string) => {
  const r = ROUTES.find((x) => x.id === id)
  return r ? `${r.method} ${r.path}` : 'ทุก route'
}
const windowText = (m: number) => (m >= 60 ? `${m / 60} ชั่วโมง` : `${m} นาที`)

function Alerts() {
  const { data } = useQuery(queries.alerts())
  const [creating, setCreating] = useState(false)
  return (
    <>
      <PageHead title="การแจ้งเตือน" note="ส่งผ่าน webhook หรืออีเมลเมื่อค่าเกินเกณฑ์">
        {!creating && <Button kind="primary" onClick={() => setCreating(true)}><Plus size={15} aria-hidden />สร้างกฎ</Button>}
      </PageHead>
      <div className="space-y-4">
        {creating && <CreateForm onDone={() => setCreating(false)} />}
        {!data ? <Card><Loading /></Card> : data.length === 0 ? <Card><Empty title="ยังไม่มีกฎการแจ้งเตือน">สร้างกฎแรกเพื่อให้รู้ก่อนผู้ใช้เมื่อระบบช้าหรือพัง</Empty></Card> : (
          <ul className="space-y-3">{data.map((r) => <li key={r.id}><RuleCard rule={r} /></li>)}</ul>
        )}
      </div>
    </>
  )
}

function useAlertMutation<T>(fn: (v: T) => Promise<unknown>, onDone?: () => void) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['alerts'] })
      onDone?.()
    },
  })
}

function RuleCard({ rule: r }: { rule: AlertRule }) {
  const toggle = useAlertMutation((on: boolean) => api.toggleAlert(r.id, on))
  const remove = useAlertMutation(() => api.deleteAlert(r.id))
  const m = METRIC[r.metric]
  const Icon = r.channel === 'email' ? Mail : Webhook
  return (
    <Card className={cx('px-4 py-3.5', !r.enabled && 'opacity-70')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">
            {r.name}
            {!r.enabled ? <Badge tone="neutral">ปิดอยู่</Badge> : r.firing ? <Badge tone="critical">กำลังแจ้งเตือน</Badge> : <Badge tone="good">ปกติ</Badge>}
          </h2>
          <p>
            {r.metric === 'newError' ? 'พบข้อผิดพลาดใหม่' : `${m.label} เกิน ${m.show(r.threshold)}`} ใน {windowText(r.windowMinutes)} ที่ <span className="font-mono text-[13px]">{routeName(r.routeId)}</span>
          </p>
          <p className="text-muted-foreground flex items-center gap-1.5 text-[13px] break-all"><Icon size={14} className="shrink-0" aria-hidden />{r.target}</p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button" role="switch" aria-checked={r.enabled} aria-label={`เปิดใช้กฎ ${r.name}`} disabled={toggle.isPending} onClick={() => toggle.mutate(!r.enabled)}
            className={cx('relative h-6 w-10 rounded-full transition-colors', r.enabled ? 'bg-primary' : 'bg-axis')}
          >
            <span className={cx('bg-card absolute top-1 left-1 size-4 rounded-full transition-transform', r.enabled && 'translate-x-4')} />
          </button>
          <button type="button" aria-label={`ลบกฎ ${r.name}`} disabled={remove.isPending} onClick={() => remove.mutate(undefined)} className="text-muted-foreground hover:text-critical-ink grid size-9 place-items-center rounded-md"><Trash2 size={16} /></button>
        </div>
      </div>
      <dl className="border-border mt-3 flex flex-wrap gap-x-8 gap-y-2 border-t pt-3 text-[13px]">
        <div><dt className="text-muted-foreground">ค่าล่าสุด</dt><dd className="font-medium tabular-nums">{r.current === null ? 'ข้อมูลไม่พอ' : m.show(r.current)}</dd></div>
        <div className="min-w-0 flex-1">
          <dt className="text-muted-foreground">เกินเกณฑ์ใน 24 ชั่วโมงล่าสุด</dt>
          <dd>
            {r.incidents.length === 0 ? 'ไม่มี' : (
              <ul className="flex flex-wrap gap-x-5 tabular-nums">
                {r.incidents.slice(0, 4).map((i) => <li key={i.start}>{dateTime(i.start)} {i.end ? `ถึง ${dateTime(i.end)}` : 'ถึงตอนนี้'} <span className="text-muted-foreground">สูงสุด {m.show(i.peak)}</span></li>)}
                {r.incidents.length > 4 && <li className="text-muted-foreground">และอีก {r.incidents.length - 4} ครั้ง</li>}
              </ul>
            )}
          </dd>
        </div>
      </dl>
    </Card>
  )
}

const DEFAULT_THRESHOLD: Record<AlertMetric, string> = { p95: '300', errorRate: '5', newError: '1' }

function CreateForm({ onDone }: { onDone: () => void }) {
  const [form, setForm] = useState({ name: '', metric: 'p95' as AlertMetric, routeId: 'all', threshold: '300', windowMinutes: 15, channel: 'webhook' as 'webhook' | 'email', target: '' })
  const [tried, setTried] = useState(false)
  const create = useAlertMutation(api.createAlert, onDone)
  const parsed = AlertInputSchema.safeParse({ ...form, threshold: form.threshold === '' ? undefined : Number(form.threshold) })
  const errorOf = (field: string) => (tried && !parsed.success ? parsed.error.issues.find((i) => i.path[0] === field)?.message : undefined)
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))
  return (
    <Card>
      <CardHead title="สร้างกฎใหม่" note="ระบบจะประเมินกฎย้อนหลัง 24 ชั่วโมงให้ทันทีที่สร้าง" />
      <form
        noValidate className="grid gap-4 px-4 pb-4 sm:grid-cols-2 lg:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault()
          setTried(true)
          if (parsed.success) create.mutate(parsed.data)
        }}
      >
        <Field label="ชื่อกฎ" error={errorOf('name')}><input value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="เช่น หน้าสินค้าช้า" /></Field>
        <Field label="ตรวจค่า">
          <select value={form.metric} onChange={(e) => { const metric = e.target.value as AlertMetric; set({ metric, threshold: DEFAULT_THRESHOLD[metric] }) }}>
            {(Object.keys(METRIC) as AlertMetric[]).map((k) => <option key={k} value={k}>{METRIC[k].label}</option>)}
          </select>
        </Field>
        <Field label="Route">
          <select value={form.routeId} onChange={(e) => set({ routeId: e.target.value })}>
            <option value="all">ทุก route</option>
            {ROUTES.map((r) => <option key={r.id} value={r.id}>{r.method} {r.path}</option>)}
          </select>
        </Field>
        <Field label={form.metric === 'newError' ? 'จำนวนขั้นต่ำ (ชนิด)' : `เกินกว่า (${METRIC[form.metric].unit})`} error={errorOf('threshold')}>
          <input type="number" inputMode="decimal" value={form.threshold} onChange={(e) => set({ threshold: e.target.value })} />
        </Field>
        <Field label="ในช่วง">
          <select value={form.windowMinutes} onChange={(e) => set({ windowMinutes: Number(e.target.value) })}>
            {[15, 30, 60, 120].map((m) => <option key={m} value={m}>{windowText(m)}</option>)}
          </select>
        </Field>
        <div className="space-y-1">
          <p className="text-[13px] font-medium">ส่งผ่าน</p>
          <Segmented label="ส่งผ่าน" value={form.channel} onChange={(channel) => set({ channel, target: '' })} options={[{ value: 'webhook', label: 'Webhook' }, { value: 'email', label: 'อีเมล' }]} />
        </div>
        <Field label={form.channel === 'email' ? 'อีเมลผู้รับ' : 'Webhook URL'} error={errorOf('target')} wide>
          <input type={form.channel === 'email' ? 'email' : 'url'} value={form.target} onChange={(e) => set({ target: e.target.value })} placeholder={form.channel === 'email' ? 'dev@example.com' : 'https://example.com/hook'} />
        </Field>
        <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-1 lg:justify-end">
          <Button onClick={onDone}>ยกเลิก</Button>
          <Button type="submit" kind="primary" disabled={create.isPending}>สร้างกฎ</Button>
        </div>
      </form>
    </Card>
  )
}

function Field({ label, error, wide, children }: { label: string; error?: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={cx('block space-y-1 [&_input]:w-full [&_select]:w-full', wide && 'sm:col-span-2')}>
      <span className="text-[13px] font-medium">{label}</span>
      {children}
      {error && <span role="alert" className="text-critical-ink block text-[13px]">{error}</span>}
    </label>
  )
}
