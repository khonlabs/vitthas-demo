import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { LayerDot, LayerLegend, LayerStrip, LAYERS, FRAMEWORK_LABEL } from '~/components/layers'
import { Stack } from '~/components/stack'
import { Badge, Card, CardHead, PageHead, RouteName, Segmented, StatusBadge, TextLink } from '~/components/common'
import { Waterfall } from '~/components/waterfall'
import { dateTime, ms, percent, time, times } from '~/lib/format'
import { queries } from '~/lib/queries'
import { REPEAT_MIN, withoutAdapter } from '~/lib/span-tree'
import type { Span } from '~/schemas'
import { useUi } from '~/stores/ui'

export const Route = createFileRoute('/traces/$traceId')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(queries.trace(params.traceId)),
  head: ({ loaderData }) => ({ meta: [{ title: `Trace ${loaderData?.trace.path ?? ''} | Vitthas` }] }),
  component: TracePage,
})

/** หา query ที่ถูกเรียกซ้ำจาก parent เดียวกัน */
function findRepeat(spans: Span[]) {
  const g = Map.groupBy(spans.filter((s) => s.layer === 'db'), (s) => `${s.parentId}|${s.attributes['db.statement']}`)
  const run = [...g.values()].sort((a, b) => b.length - a.length)[0]
  return run && run.length >= REPEAT_MIN ? run : null
}

function TracePage() {
  const { traceId } = Route.useParams()
  const { data } = useSuspenseQuery(queries.trace(traceId))
  const { traceView, setTraceView } = useUi()
  const { trace, spans, deploy, routeP50 } = data
  const thrower = spans.find((s) => s.error)
  const repeat = findRepeat(spans)
  const [selectedId, setSelected] = useState<string>((thrower ?? repeat?.[0] ?? spans[0]).id)
  const byId = new Map(spans.map((s) => [s.id, s]))
  const plain = traceView === 'plain'
  const visible = plain ? withoutAdapter(spans) : spans
  // span ที่เลือกอาจถูกซ่อนเมื่อสลับมุมมอง ให้ไปที่ตัวแม่ที่ยังเห็นอยู่
  let selected = byId.get(selectedId) ?? spans[0]
  while (!visible.some((s) => s.id === selected.id) && selected.parentId) selected = byId.get(selected.parentId)!
  const ratio = trace.duration / routeP50

  return (
    <>
      <PageHead
        back={<Link to="/requests">คำขอ</Link>}
        title={<span className="inline-flex flex-wrap items-center gap-2.5"><RouteName method={trace.method} path={trace.path} /><StatusBadge status={trace.status} /></span>}
        note={<>
          {ms(trace.duration)}{ratio >= 1.5 && <> ช้ากว่าค่ากลางของ route นี้ {times(ratio)}</>} · {dateTime(trace.ts)} น. · <span className="font-mono text-xs break-all">{trace.id}</span>
        </>}
      />
      <div className="space-y-4">
        {(thrower || repeat || deploy) && (
          <Card>
            <CardHead title="สิ่งที่พบใน trace นี้" />
            <ul className="space-y-2 px-4 pb-4">
              {thrower?.error && (
                <li className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <Badge tone="critical">ข้อผิดพลาด</Badge>
                  <span><strong className="font-semibold">{thrower.error.type}</strong> เกิดที่ <code className="font-mono text-[13px]">{thrower.name}</code> ในชั้น {thrower.layer}</span>
                  <TextLink to="/errors/$fingerprint" params={{ fingerprint: thrower.error.fingerprint }}>ดูกลุ่มข้อผิดพลาด</TextLink>
                </li>
              )}
              {repeat && (
                <li className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <Badge tone="warn">N+1 query</Badge>
                  <span>
                    <code className="font-mono text-[13px]">{byId.get(repeat[0].parentId!)!.name}</code> เรียก query เดิมซ้ำ {repeat.length} ครั้ง
                    รวม {ms(repeat.reduce((s, x) => s + x.duration, 0))} หรือ {percent(repeat.reduce((s, x) => s + x.duration, 0) / trace.duration)} ของคำขอ
                  </span>
                </li>
              )}
              {deploy && (
                <li className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <Badge tone="neutral">รุ่น {trace.version}</Badge>
                  <span>เกิดหลัง deploy {deploy.service} เมื่อ {time(deploy.ts)} น. <span className="text-muted-foreground">({deploy.message})</span></span>
                  <TextLink to="/deploys/$deployId" params={{ deployId: deploy.id }}>เทียบก่อนและหลัง</TextLink>
                </li>
              )}
            </ul>
          </Card>
        )}
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          <Card className="min-w-0">
            <CardHead title="ลำดับการทำงาน" note={plain ? 'เห็นเฉพาะ HTTP และฐานข้อมูล เหมือน trace ที่ไม่มี adapter' : 'ชื่อขั้นตอนตรงกับโค้ดที่เขียนจริง'}>
              <Segmented label="มุมมอง" value={traceView} onChange={setTraceView} options={[{ value: 'framework', label: 'ระดับเฟรมเวิร์ก' }, { value: 'plain', label: 'ไม่มี adapter' }]} />
            </CardHead>
            {!plain && <div className="space-y-2.5 px-4 pt-1 pb-3"><LayerStrip layers={trace.layers} tall /><LayerLegend /></div>}
            <Waterfall spans={spans} selectedId={selected.id} onSelect={setSelected} />
          </Card>
          <SpanPanel span={selected} total={trace.duration} plain={plain} />
        </div>
      </div>
    </>
  )
}

function SpanPanel({ span, total, plain }: { span: Span; total: number; plain: boolean }) {
  const attrs = Object.entries(span.attributes).filter(([k]) => k !== 'db.statement' && !(plain && k.startsWith('fw.')))
  const sql = span.attributes['db.statement']
  return (
    <Card className="xl:sticky xl:top-7" aria-label="รายละเอียดขั้นตอนที่เลือก">
      <div className="px-4 pt-3.5 pb-3">
        <h2 className="font-mono text-[14px] font-medium break-words">{span.name}</h2>
        {!plain && (
          <p className="text-muted-foreground flex items-center gap-1.5 text-[13px]">
            <LayerDot layer={span.layer} />{LAYERS[span.layer].label}
            {span.layer !== 'db' && span.layer !== 'external' && <> · {span.native} ของ {FRAMEWORK_LABEL[span.framework]}</>}
          </p>
        )}
      </div>
      <dl className="border-border grid grid-cols-3 border-y text-[13px] tabular-nums [&>div]:px-4 [&>div]:py-2.5">
        <div><dt className="text-muted-foreground">เริ่มที่</dt><dd className="font-medium">{ms(span.start)}</dd></div>
        <div><dt className="text-muted-foreground">รวม</dt><dd className="font-medium">{ms(span.duration)}</dd></div>
        <div><dt className="text-muted-foreground">ทำงานเอง</dt><dd className="font-medium">{ms(span.self)} <span className="text-muted-foreground font-normal">{percent(span.self / total)}</span></dd></div>
      </dl>
      <div className="space-y-4 px-4 py-4">
        {span.error && (
          <div className="border-border overflow-hidden rounded-md border">
            <p className="bg-critical-soft text-critical-ink px-3 py-2 text-[13px] break-words"><strong className="font-semibold">{span.error.type}</strong>: {span.error.message}</p>
            <Stack frames={span.error.stack} />
          </div>
        )}
        {sql && <pre className="bg-muted rounded-md p-3 font-mono text-xs break-words whitespace-pre-wrap">{sql}</pre>}
        <div>
          <h3 className="mb-1 text-[13px] font-semibold">Attributes</h3>
          <dl className="font-mono text-xs">
            {attrs.map(([k, v]) => (
              <div key={k} className="border-border flex justify-between gap-3 py-1.5 not-first:border-t"><dt className="text-muted-foreground">{k}</dt><dd className="text-right break-all">{v}</dd></div>
            ))}
          </dl>
        </div>
      </div>
    </Card>
  )
}
