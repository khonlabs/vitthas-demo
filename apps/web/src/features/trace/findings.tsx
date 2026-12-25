import type { Deploy, Span, TraceSummary } from '@vitthas/contracts'
import { CircleAlert, type LucideIcon, Repeat2, Rocket, Timer } from 'lucide-react'
import type { ReactNode } from 'react'
import { TextLink } from '~/components/page'
import { Button } from '~/components/ui/button'
import { dateTime, ms, percent } from '~/lib/format'
import { type NPlusOne, withoutAdapter } from '~/lib/span-tree'

type FindingsProps = {
  trace: TraceSummary
  thrower?: Span
  nPlusOne: NPlusOne | null
  bottleneck: Span | null
  deploy: Deploy | null
  /** มุมมองที่ไม่มี adapter บอกได้แค่อาการ ไม่รู้ชั้นหรือชื่อขั้นตอนในโค้ด */
  plain: boolean
  onInspect: (id: string) => void
}

/** สิ่งที่ผิดปกติในคำขอนี้ บอกก่อนให้ผู้ใช้ไล่ดูเอง */
export function Findings({ trace, thrower, nPlusOne, bottleneck, deploy, plain, onInspect }: FindingsProps) {
  const hidden = plain && bottleneck !== null && !withoutAdapter([bottleneck]).length
  if (!thrower && !nPlusOne && !bottleneck && !deploy) return null
  return (
    <ul className="mb-8 grid gap-3 lg:auto-cols-fr lg:grid-flow-col">
      {thrower?.error && (
        <Finding icon={CircleAlert} tone="text-critical-ink bg-critical-soft" title={thrower.error.type}>
          <p>
            {plain ? (
              'ถ้าไม่มี adapter จะไม่รู้ว่าเกิดที่ขั้นตอนไหน'
            ) : (
              <>
                เกิดที่ <Code>{thrower.name}</Code> ในชั้น {thrower.layer}
              </>
            )}
          </p>
          <Actions>
            {!plain && (
              <Button variant="outline" size="sm" onClick={() => onInspect(thrower.id)}>
                ดูจุดที่เกิดข้อผิดพลาด
              </Button>
            )}
            <TextLink to="/errors/$fingerprint" params={{ fingerprint: thrower.error.fingerprint }}>
              ดูกลุ่มข้อผิดพลาด
            </TextLink>
          </Actions>
        </Finding>
      )}
      {nPlusOne && (
        <Finding
          icon={Repeat2}
          tone="text-warn-ink bg-warn-soft"
          title={`N+1: query เดิมซ้ำ ${nPlusOne.spans.length} ครั้ง`}
        >
          <p>
            {plain ? 'คำขอนี้' : <Code>{nPlusOne.caller.name}</Code>} ใช้เวลาไปกับ query นี้ {ms(nPlusOne.total)}{' '}
            หรือ {percent(nPlusOne.total / trace.duration)} ของคำขอ{' '}
            {plain ? 'แต่ถ้าไม่มี adapter จะไม่รู้ว่าโค้ดส่วนไหนเรียก' : 'ลองดึงครั้งเดียวด้วย'}
          </p>
          <pre className="mt-2 rounded-md bg-muted px-2.5 py-1.5 font-mono text-[13px] break-words whitespace-pre-wrap">
            {plain ? nPlusOne.statement : batched(nPlusOne.statement)}
          </pre>
          <Actions>
            <Button variant="outline" size="sm" onClick={() => onInspect(nPlusOne.key)}>
              ดู query ที่ซ้ำ
            </Button>
          </Actions>
        </Finding>
      )}
      {bottleneck && (
        <Finding
          icon={Timer}
          tone="text-warn-ink bg-warn-soft"
          title={`${percent(bottleneck.self / trace.duration)} ของเวลาอยู่ที่ขั้นตอนเดียว`}
        >
          {hidden ? (
            <p>ถ้าไม่มี adapter จะไม่เห็นว่าเป็นขั้นตอนไหน</p>
          ) : (
            <>
              <p>
                <Code>{bottleneck.name}</Code> ใน {bottleneck.service}
                {!plain && ` ชั้น ${bottleneck.layer}`} ใช้ {ms(bottleneck.self)}
              </p>
              <Actions>
                <Button variant="outline" size="sm" onClick={() => onInspect(bottleneck.id)}>
                  ดูขั้นตอนนี้
                </Button>
              </Actions>
            </>
          )}
        </Finding>
      )}
      {deploy && (
        <Finding
          icon={Rocket}
          tone="bg-muted text-foreground"
          title={`รันบน ${deploy.service} ${deploy.version}`}
        >
          <p>
            Deploy เมื่อ {dateTime(deploy.ts)} น.
            {deploy.author && ` โดย ${deploy.author}`} {deploy.message && <Code>{deploy.message}</Code>}
          </p>
          <Actions>
            <TextLink to="/deploys/$deployId" params={{ deployId: deploy.id }}>
              เทียบก่อนและหลัง
            </TextLink>
          </Actions>
        </Finding>
      )}
    </ul>
  )
}

/** query ที่ดึงทีละแถว เขียนเป็นดึงหลายแถวในครั้งเดียว ตามวิธีเขียนตัวแปรของ PostgreSQL หรือ MySQL */
const batched = (statement: string) => statement.replace(/= \$1\b/, '= ANY($1)').replace(/= \?/, 'IN (?)')

type FindingProps = { icon: LucideIcon; tone: string; title: string; children: ReactNode }

function Finding({ icon: Icon, tone, title, children }: FindingProps) {
  return (
    <li className="flex min-w-0 gap-3 rounded-xl border p-4">
      <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${tone}`}>
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-[15px] leading-8 font-semibold">{title}</h2>
        <div className="text-muted-foreground">{children}</div>
      </div>
    </li>
  )
}

const Code = ({ children }: { children: ReactNode }) => (
  <code className="font-mono text-[13px] break-words text-foreground">{children}</code>
)
const Actions = ({ children }: { children: ReactNode }) => (
  <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">{children}</div>
)
