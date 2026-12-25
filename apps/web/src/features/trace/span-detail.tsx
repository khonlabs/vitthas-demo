import type { Span } from '@vitthas/contracts'
import { frameworkLabel } from '@vitthas/semantics'
import type { ReactNode } from 'react'
import { LayerIcon } from '~/components/layers'
import { StackTrace } from '~/components/stack-trace'
import { count, ms, percent } from '~/lib/format'
import { type Row, sumDuration } from '~/lib/span-tree'

type StepDetailProps = {
  row: Row
  /** How long the timeline is. */
  total: number
  /** How long the request took, or the queued job that the step ran in. */
  within: number
  plain: boolean
}

/** A stream can go on for long after the answer, and then it is not a share of the request. */
const shareOf = (time: number, within: number) => (time > within ? undefined : percent(time / within))

export const StepDetail = ({ row, ...rest }: StepDetailProps) =>
  row.kind === 'span' ? (
    <SpanDetail span={row.span} {...rest} />
  ) : (
    <RepeatDetail spans={row.spans} {...rest} />
  )

/** A whole group of identical queries, with the total and average instead of one call at a time. */
function RepeatDetail({ spans, total, within, plain }: { spans: Span[] } & Omit<StepDetailProps, 'row'>) {
  const [first] = spans
  const sum = sumDuration(spans)
  return (
    <div className="divide-y">
      <div className="p-4">
        <h2 className="font-mono text-[15px] font-medium break-words">{first.name}</h2>
        <p className="mt-1 flex items-center gap-1.5 text-[13px] text-muted-foreground">
          {!plain && <LayerIcon layer={first.layer} />}
          The same query, one after another
        </p>
        <Timeline spans={spans} total={total} />
        <dl className="mt-3 grid grid-cols-3 gap-3 tabular-nums">
          <Figure label="Ran" value={count(spans.length, 'time')} />
          <Figure label="Total time" value={ms(sum)} note={shareOf(sum, within)} />
          <Figure label="Average" value={ms(sum / spans.length)} />
        </dl>
      </div>
      <Statement sql={first.attributes['db.query.text']} />
    </div>
  )
}

function SpanDetail({ span, total, within, plain }: { span: Span } & Omit<StepDetailProps, 'row'>) {
  const sql = span.attributes['db.query.text']
  const attributes = Object.entries(span.attributes).filter(
    ([key]) => key !== 'db.query.text' && !(plain && key.startsWith('fw.')),
  )
  return (
    <div className="divide-y">
      <div className="p-4">
        <h2 className="font-mono text-[15px] font-medium break-words">{span.name}</h2>
        {!plain && (
          <p className="mt-1 flex items-center gap-1.5 text-[13px] text-muted-foreground">
            <LayerIcon layer={span.layer} />
            {span.layer}
            {/* Only for steps where the adapter gives the framework's own name */}
            {span.native && `, ${span.native} in ${frameworkLabel(span.framework)}`}
          </p>
        )}
        <Timing span={span} total={total} within={within} />
      </div>
      {span.error && (
        <div>
          <p className="bg-critical-soft px-4 py-3 break-words text-critical-ink">
            <strong className="block font-semibold">{span.error.type}</strong>
            {span.error.message}
          </p>
          <StackTrace frames={span.error.stack} />
        </div>
      )}
      {sql && <Statement sql={sql} />}
      <Block title="Attributes">
        <dl className="font-mono text-[13px]">
          {attributes.map(([key, value]) => (
            <div key={key} className="flex justify-between gap-4 py-1">
              <dt className="text-muted-foreground">{key}</dt>
              <dd className="text-right break-all">{value}</dd>
            </div>
          ))}
        </dl>
      </Block>
    </div>
  )
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="p-4">
      <h3 className="mb-2 text-[13px] font-semibold">{title}</h3>
      {children}
    </div>
  )
}

const Statement = ({ sql }: { sql: ReactNode }) => (
  <Block title="SQL">
    <pre className="rounded-md bg-muted p-3 font-mono text-[13px] break-words whitespace-pre-wrap">{sql}</pre>
  </Block>
)

/** Where this step sits in the request, and how much was its own work and not waiting for the steps inside it. */
const Timing = ({ span, total, within }: { span: Span; total: number; within: number }) => (
  <>
    <Timeline spans={[span]} total={total} />
    <dl className="mt-3 grid grid-cols-3 gap-3 tabular-nums">
      <Figure label="Starts at" value={ms(span.start)} />
      <Figure label="Total time" value={ms(span.duration)} note={shareOf(span.duration, within)} />
      <Figure label="Own time" value={ms(span.self)} note={shareOf(span.self, within)} />
    </dl>
  </>
)

const Timeline = ({ spans, total }: { spans: Span[]; total: number }) => (
  <div aria-hidden className="relative mt-4 h-1.5 overflow-hidden rounded-full bg-muted">
    {spans.map((s, i) => (
      <span
        key={i}
        className="absolute inset-y-0 min-w-px rounded-full bg-foreground transition-[left,width] duration-300 ease-out-quart"
        style={{ left: `${(s.start / total) * 100}%`, width: `${(s.duration / total) * 100}%` }}
      />
    ))}
  </div>
)

const Figure = ({ label, value, note }: { label: string; value: string; note?: string }) => (
  <div>
    <dt className="text-[13px] text-muted-foreground">{label}</dt>
    <dd className="font-semibold">
      {value} {note && <span className="text-[13px] font-normal text-muted-foreground">{note}</span>}
    </dd>
  </div>
)
