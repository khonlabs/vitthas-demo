import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Cited, ExplanationState, IssueExplanation } from '@vitthas/contracts'
import { LoaderCircle, RotateCcw, Sparkles, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { Panel, Section, TextLink } from '~/components/page'
import { SectionError } from '~/components/states'
import { Button } from '~/components/ui/button'
import { AI_PROVIDERS } from '~/lib/ai-providers'
import { api } from '~/lib/api'
import { MIN } from '~/lib/duration'
import { ago, dateTime } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import { useCurrentUser } from '~/lib/session'
import { Citations } from './citations'
import { Prose } from './prose'

type Attempt = NonNullable<ExplanationState['attempt']>
type Ai = NonNullable<ExplanationState['ai']>

/** สาเหตุที่ AI สรุปจากหลักฐาน ใช้เหมือนกันในหน้าปัญหาและหน้าข้อผิดพลาด */
export function ExplanationSection({ issueId, className }: { issueId: string; className?: string }) {
  const { project } = useScope()
  const query = useQuery(queries.explanation(project, issueId))
  const client = useQueryClient()
  const request = useMutation({
    mutationFn: () => api.requestExplanation(project, issueId),
    onSuccess: (state) => client.setQueryData(queries.explanation(project, issueId).queryKey, state),
    onError: (error) => toast.error(error.message),
  })
  if (query.isPending) return null
  if (query.isError && !query.data)
    return (
      <Section title="คำอธิบายจาก AI" className={className}>
        <SectionError query={query} />
      </Section>
    )

  const { ai, explanation, attempt } = query.data
  if (!ai && !explanation) return <NotConnected className={className} />
  const waiting = attempt?.status === 'pending'
  const ask = (label: string, primary = false) =>
    ai && (
      <Button
        variant={primary ? 'default' : 'outline'}
        size="lg"
        focusableWhenDisabled
        disabled={request.isPending || waiting}
        onClick={() => request.mutate()}
      >
        {primary ? <Sparkles aria-hidden /> : <RotateCcw aria-hidden />} {label}
      </Button>
    )

  return (
    <Section title="คำอธิบายจาก AI" className={className} actions={explanation && ask('อธิบายใหม่')}>
      <Panel>
        <div role="status">
          {attempt?.status === 'pending' && <Waiting attempt={attempt} now={query.dataUpdatedAt} />}
          {attempt?.status === 'failed' && (
            <Notice>
              อธิบายไม่สำเร็จ {attempt.error} {!explanation && ask('ลองอีกครั้ง')}
            </Notice>
          )}
          {explanation?.outdated && !attempt && (
            <Notice>พบหลักฐานเพิ่มหลังจากคำอธิบายนี้ กดอธิบายใหม่เพื่อรวมเข้าไปด้วย</Notice>
          )}
        </div>
        {explanation && <Explained {...explanation} />}
        {!explanation && !attempt && ai && <Offer ai={ai}>{ask('อธิบายปัญหานี้', true)}</Offer>}
      </Panel>
    </Section>
  )
}

/** ไม่ตั้งค่าก็ใช้ส่วนอื่นได้ครบ จึงบอกเฉพาะคนที่ตั้งได้ */
function NotConnected({ className }: { className?: string }) {
  const { role } = useCurrentUser()
  if (role !== 'owner') return null
  return (
    <p className={className}>
      <span className="text-muted-foreground">ให้ AI ช่วยสรุปสาเหตุจากหลักฐานได้</span>{' '}
      <TextLink to="/settings/ai">เชื่อมต่อ AI</TextLink>
    </p>
  )
}

const Offer = ({ ai: { provider, model }, children }: { ai: Ai; children: ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 p-5">
    <div className="max-w-[60ch] min-w-0">
      <p>สรุปสาเหตุจากหลักฐานที่ระบบวัดได้ ทุกข้อกดดูหลักฐานที่ใช้ได้</p>
      <p className="mt-1 text-[13px] text-muted-foreground">
        ส่งเฉพาะหลักฐานของปัญหานี้ไปที่ {AI_PROVIDERS[provider].recipient} ({model}) โดยตัดค่าใน query และตัวเลข อีเมล กับ
        IP ในข้อความผิดพลาดออกก่อน
      </p>
    </div>
    {children}
  </div>
)

function Waiting({ attempt, now }: { attempt: Attempt; now: number }) {
  const isSlow = now - attempt.createdAt > 2 * MIN
  return (
    <div className="flex items-start gap-3 p-5 not-last:border-b">
      <LoaderCircle className="mt-1 size-4 shrink-0 animate-spin text-primary" aria-hidden />
      <div>
        <p>{attempt.model} กำลังอ่านหลักฐาน</p>
        <p className="text-[13px] text-muted-foreground">
          {isSlow
            ? 'นานกว่าปกติ โมเดลที่รันเองบนเครื่องที่ไม่มี GPU อาจใช้หลายนาที ถ้าไม่ใช่ ให้ตรวจว่า worker ทำงานอยู่'
            : 'ไปหน้าอื่นก่อนได้ คำอธิบายจะอยู่ที่นี่เมื่อกลับมา'}
        </p>
      </div>
    </div>
  )
}

const Notice = ({ children }: { children: ReactNode }) => (
  <div className="flex items-center gap-3 bg-warn-soft px-5 py-3 text-warn-ink">
    <TriangleAlert className="size-4 shrink-0" aria-hidden />
    <div className="flex min-w-0 grow flex-wrap items-center justify-between gap-3">{children}</div>
  </div>
)

function Explained({ content, evidence, model, createdAt }: IssueExplanation) {
  const { summary, claims, nextSteps, unknowns } = content
  const list = (items: Cited[]) => (
    <ul className="space-y-3">
      {items.map((item) => (
        <li key={item.text}>
          <Prose text={item.text} />
          <Citations ids={item.evidence} evidence={evidence} />
        </li>
      ))}
    </ul>
  )
  return (
    <div className="p-5">
      <p className="max-w-[72ch] text-[17px] leading-relaxed font-medium text-pretty">
        <Prose text={summary.text} />
        <Citations ids={summary.evidence} evidence={evidence} />
      </p>
      <div className="mt-6 grid gap-x-10 gap-y-6 lg:grid-cols-2">
        <Part title="เพราะอะไร">{list(claims)}</Part>
        <div className="space-y-6">
          {nextSteps.length > 0 && <Part title="ทำอะไรต่อ">{list(nextSteps)}</Part>}
          {unknowns.length > 0 && (
            <Part title="หลักฐานยังบอกไม่ได้">
              <ul className="space-y-2 text-muted-foreground">
                {unknowns.map((text) => (
                  <li key={text}>
                    <Prose text={text} />
                  </li>
                ))}
              </ul>
            </Part>
          )}
        </div>
      </div>
      <p className="mt-6 border-t pt-3 text-[13px] text-muted-foreground">
        {model} อธิบายไว้ <span title={`${dateTime(createdAt)} น.`}>{ago(createdAt)}</span>{' '}
        ตัวเลขและชื่อตรวจกับหลักฐานแล้ว แต่ข้อสรุปยังผิดได้ ควรเปิดหลักฐานดูก่อนแก้
      </p>
    </div>
  )
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="min-w-0">
    <h3 className="mb-2 font-semibold">{title}</h3>
    {children}
  </div>
)
