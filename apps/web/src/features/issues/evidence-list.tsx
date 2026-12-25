import { type Evidence, LayerSchema } from '@vitthas/contracts'
import type { ReactNode } from 'react'
import { Code, CodeText } from '~/components/code-text'
import { LayerTag } from '~/components/layers'
import { TextLink } from '~/components/page'
import { dateTime, int, ms, percent } from '~/lib/format'

/** สิ่งที่วัดได้ซึ่งทำให้ระบบสรุปว่าเป็นปัญหา เรียงตามลำดับที่ควรอ่าน */
export const EvidenceList = ({ evidence }: { evidence: Evidence[] }) => (
  <ol className="space-y-3">
    {evidence.map((item) => (
      <li key={item.id} className="rounded-xl border p-4">
        <EvidenceItem item={item} />
      </li>
    ))}
  </ol>
)

export function EvidenceItem({ item }: { item: Evidence }) {
  switch (item.type) {
    case 'metric':
      return <Metric item={item} />
    case 'deployment':
      return (
        <Body
          title={
            <>
              Deploy{' '}
              <TextLink to="/deploys/$deployId" params={{ deployId: item.deploy.id }}>
                {item.deploy.service} {item.deploy.version}
              </TextLink>
            </>
          }
        >
          <p>
            เมื่อ {dateTime(item.deploy.ts)} น.
            {item.deploy.author && ` โดย ${item.deploy.author}`}{' '}
            {item.deploy.message && <Code>{item.deploy.message}</Code>}
          </p>
          <ul className="font-mono text-[13px]">
            {item.deploy.filesChanged.map((file) => (
              <li key={file} className="break-all">
                {file}
              </li>
            ))}
          </ul>
        </Body>
      )
    case 'span':
      return (
        <Body title={`ขั้นตอนนี้ใช้ ${ms(item.durationMs)}`} trace={item.traceId}>
          <CodeText>{item.label}</CodeText>
        </Body>
      )
    case 'repeated_query':
      return (
        <Body
          title={`ส่ง query เดิม ${int(item.count)} ครั้งในคำขอเดียว รวม ${ms(item.totalMs)}`}
          trace={item.traceId}
        >
          <CodeText>{item.statement}</CodeText>
        </Body>
      )
    case 'exception':
      return (
        <Body
          title={
            <>
              <TextLink to="/errors/$fingerprint" params={{ fingerprint: item.fingerprint }}>
                {item.exceptionType}
              </TextLink>{' '}
              {int(item.count)} ครั้ง
            </>
          }
          trace={item.traceId}
        >
          <p>
            เกิดที่ <Code>{item.thrownIn}</Code>
          </p>
          <CodeText>{item.message}</CodeText>
          <ol className="space-y-1 font-mono text-[13px] break-all">
            {item.stack.map(({ fn, file, line }) => (
              <li key={`${file}:${line}`}>
                <span className="text-foreground">{fn}</span>
                <span className="block">
                  {file}:{line}
                </span>
              </li>
            ))}
          </ol>
        </Body>
      )
    case 'dependency':
      return (
        <Body title={`รอ ${item.target} ${percent(item.share)} ของเวลาทั้งคำขอ`}>
          <p>
            คำขอทั่วไปรอ {ms(item.typicalMs)}{' '}
            {item.usualMs === null ? 'และช้าแบบนี้ตลอดช่วงที่มีข้อมูล' : `ในช่วงที่ช้า เทียบกับ ${ms(item.usualMs)} ในช่วงอื่น`}{' '}
            วัดจาก {int(item.sampleSize)} คำขอ
          </p>
        </Body>
      )
  }
}

type MetricEvidence = Extract<Evidence, { type: 'metric' }>

export const METRIC_LABEL: Record<MetricEvidence['metric'], string> = {
  p95: 'p95',
  error_rate: 'สัดส่วนที่ล้มเหลว',
  layer_time: 'เวลาเฉลี่ยในชั้น',
}

/** ค่าก่อนและหลังบนมาตราส่วนเดียวกัน */
function Metric({ item: { metric, label, unit, before, after, sampleSize } }: { item: MetricEvidence }) {
  const show = unit === 'ms' ? ms : percent
  const max = Math.max(before, after)
  const layer = metric === 'layer_time' ? LayerSchema.safeParse(label).data : undefined
  const sides = [
    { side: 'ก่อน', value: before, count: sampleSize.before, color: 'bg-axis' },
    { side: 'หลัง', value: after, count: sampleSize.after, color: 'bg-critical' },
  ]
  return (
    <Body
      title={
        <>
          {METRIC_LABEL[metric]} {layer && <LayerTag layer={layer} />}
        </>
      }
    >
      <dl className="space-y-1.5 text-[13px] tabular-nums">
        {sides.map(({ side, value, count, color }) => (
          <div key={side} className="grid grid-cols-[2rem_minmax(0,1fr)_4rem_6rem] items-center gap-3">
            <dt>{side}</dt>
            <dd aria-hidden className="h-2 rounded-[3px] bg-muted">
              <div
                className={`h-full rounded-[3px] ${color}`}
                style={{ width: `${max > 0 ? (value / max) * 100 : 0}%` }}
              />
            </dd>
            <dd className="text-right font-semibold text-foreground">{show(value)}</dd>
            <dd className="text-right">{int(count)} คำขอ</dd>
          </div>
        ))}
      </dl>
    </Body>
  )
}

type BodyProps = { title: ReactNode; trace?: string; children: ReactNode }

const Body = ({ title, trace, children }: BodyProps) => (
  <>
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h3 className="min-w-0 text-[15px] font-semibold break-words">{title}</h3>
      {trace && (
        <TextLink to="/traces/$traceId" params={{ traceId: trace }} className="shrink-0">
          เปิด trace ตัวอย่าง
        </TextLink>
      )}
    </div>
    <div className="mt-2 space-y-2 text-muted-foreground">{children}</div>
  </>
)
