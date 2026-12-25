import { type Evidence, LayerSchema } from '@vitthas/contracts'
import type { ReactNode } from 'react'
import { Code, CodeText } from '~/components/code-text'
import { LayerTag } from '~/components/layers'
import { TextLink } from '~/components/page'
import { count, dateTime, ms, percent } from '~/lib/format'

/** The measurements that made the system report an issue, in the order they should be read */
export const EvidenceList = ({ evidence }: { evidence: Evidence[] }) => (
  <ol className="space-y-3">
    {evidence.map((item) => (
      <li key={item.id} className="rounded-xl border bg-card p-4">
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
            {dateTime(item.deploy.ts)}
            {item.deploy.author && ` by ${item.deploy.author}`}{' '}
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
        <Body title={`This step took ${ms(item.durationMs)}`} trace={item.traceId}>
          <CodeText>{item.label}</CodeText>
        </Body>
      )
    case 'repeated_query':
      return (
        <Body
          title={`Same query ${count(item.count, 'time')} in one request, ${ms(item.totalMs)} in total`}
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
              {count(item.count, 'time')}
            </>
          }
          trace={item.traceId}
        >
          <p>
            Thrown in <Code>{item.thrownIn}</Code>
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
        <Body title={`${percent(item.share)} of the request is spent waiting for ${item.target}`}>
          <p>
            A typical request waits {ms(item.typicalMs)}
            {item.usualMs === null
              ? ', and it has been this slow for as long as there is data.'
              : ` in the slow period, compared with ${ms(item.usualMs)} at other times.`}{' '}
            Measured on {count(item.sampleSize, 'request')}.
          </p>
        </Body>
      )
  }
}

type MetricEvidence = Extract<Evidence, { type: 'metric' }>

export const METRIC_LABEL: Record<MetricEvidence['metric'], string> = {
  p95: 'p95',
  error_rate: 'Failed requests',
  layer_time: 'Average time in',
}

/** Values before and after on the same scale */
function Metric({ item: { metric, label, unit, before, after, sampleSize } }: { item: MetricEvidence }) {
  const show = unit === 'ms' ? ms : percent
  const max = Math.max(before, after)
  const layer = metric === 'layer_time' ? LayerSchema.safeParse(label).data : undefined
  const sides = [
    { side: 'Before', value: before, requests: sampleSize.before, color: 'bg-axis' },
    { side: 'After', value: after, requests: sampleSize.after, color: 'bg-critical' },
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
        {sides.map(({ side, value, requests, color }) => (
          <div key={side} className="grid grid-cols-[2.75rem_minmax(0,1fr)_4rem_6rem] items-center gap-3">
            <dt>{side}</dt>
            <dd aria-hidden className="h-2 rounded-[3px] bg-muted">
              <div
                className={`h-full rounded-[3px] ${color}`}
                style={{ width: `${max > 0 ? (value / max) * 100 : 0}%` }}
              />
            </dd>
            <dd className="text-right font-semibold text-foreground">{show(value)}</dd>
            <dd className="text-right">{count(requests, 'request')}</dd>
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
          Open example trace
        </TextLink>
      )}
    </div>
    <div className="mt-2 space-y-2 text-muted-foreground">{children}</div>
  </>
)
