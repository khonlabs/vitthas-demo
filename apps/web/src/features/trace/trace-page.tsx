import { useSuspenseQuery } from '@tanstack/react-query'
import { useParams } from '@tanstack/react-router'
import type { Layer, TraceDetail, TraceSummary } from '@vitthas/contracts'
import { ListTree } from 'lucide-react'
import { useState } from 'react'
import { RouteName, StatusCode } from '~/components/badges'
import { CopyButton } from '~/components/copy-button'
import { LayerBar, LayerLegend } from '~/components/layers'
import { BackLink, PageHeader, Section, TextLink } from '~/components/page'
import { Segmented } from '~/components/segmented'
import { EmptyState } from '~/components/states'
import { Button } from '~/components/ui/button'
import { Drawer, DrawerClose, DrawerContent, DrawerTitle } from '~/components/ui/drawer'
import { useMediaQuery } from '~/hooks/use-media-query'
import { dateTime, ms, times } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import { allRows, closestRow, findBottleneck, findNPlusOne, withoutAdapter } from '~/lib/span-tree'
import { useUi } from '~/stores/ui'
import { Findings } from './findings'
import { LayerBreakdown } from './layer-breakdown'
import { StepDetail } from './span-detail'
import { Waterfall } from './waterfall'

/** ช้ากว่าค่ากลางเกินเท่านี้จึงควรพูดถึง */
const SLOW_RATIO = 1.5

export function TracePage() {
  const { project } = useScope()
  const { traceId } = useParams({ from: '/_app/traces/$traceId' })
  const { data } = useSuspenseQuery(queries.trace(project, traceId))
  return (
    <>
      <TraceHeader trace={data.trace} routeP50={data.routeP50} />
      {data.spans.length > 0 ? <TraceExplorer data={data} /> : <SummaryOnly trace={data.trace} />}
    </>
  )
}

function TraceHeader({ trace, routeP50 }: Pick<TraceDetail, 'trace' | 'routeP50'>) {
  const ratio = trace.duration / routeP50
  return (
    <PageHeader
      back={<BackLink to="/requests">คำขอ</BackLink>}
      title={
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <RouteName method={trace.method} path={trace.path} className="text-[1.5rem]" />
          <StatusCode {...trace} />
        </span>
      }
      note={
        <>
          ใช้เวลา <strong className="font-semibold text-foreground">{ms(trace.duration)}</strong>
          {ratio >= SLOW_RATIO && ` ช้ากว่าค่ากลาง ${ms(routeP50)} ของ route นี้ ${times(ratio)}`} เมื่อ{' '}
          {dateTime(trace.ts)} น.
        </>
      }
      actions={
        <CopyButton text={trace.id} size="lg">
          <span className="font-mono text-[13px]">{trace.id.slice(0, 8)}</span>
        </CopyButton>
      }
    />
  )
}

/** ทุกคำขอถูกนับและสรุปไว้เสมอ แต่ span มีเฉพาะที่นโยบายเลือกเก็บและยังไม่หมดอายุ */
const SummaryOnly = ({ trace }: { trace: TraceSummary }) => (
  <>
    <Section title="เวลาหมดไปกับชั้นไหน">
      <LayerBar layers={trace.layers} className="h-7 rounded-lg" />
      <LayerLegend />
    </Section>
    <EmptyState
      icon={ListTree}
      title="เก็บไว้แค่สรุปของคำขอนี้"
      action={
        <TextLink to="/connect" hash="sampling">
          เลือกว่าจะเก็บ trace ไหน
        </TextLink>
      }
    >
      ลำดับการทำงานไม่ได้ถูกเลือกเก็บตามนโยบาย sampling หรือหมดอายุไปแล้ว
    </EmptyState>
  </>
)

function TraceExplorer({ data }: { data: TraceDetail }) {
  const traceView = useUi((s) => s.traceView)
  const setTraceView = useUi((s) => s.setTraceView)
  const { trace, spans, deploy, routeP50 } = data
  const plain = traceView === 'plain'
  const shown = plain ? withoutAdapter(spans) : spans

  const thrower = spans.find((s) => s.error)
  const nPlusOne = findNPlusOne(spans)
  const ratio = trace.duration / routeP50
  // N+1 และข้อผิดพลาดอธิบายได้ชัดกว่า จึงหาคอขวดเมื่อไม่มีทั้งสองอย่าง
  const bottleneck = thrower || nPlusOne || ratio < SLOW_RATIO ? null : findBottleneck(spans)
  const [selectedKey, setSelectedKey] = useState(
    thrower?.id ?? nPlusOne?.key ?? bottleneck?.id ?? spans[0].id,
  )
  const selected = closestRow(selectedKey, allRows(spans), allRows(shown))
  const [focusLayer, setFocusLayer] = useState<Layer | null>(null)

  const wide = useMediaQuery('(min-width: 80rem)', true)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const inspect = (key: string) => {
    setSelectedKey(key)
    if (!wide) setDrawerOpen(true)
  }

  return (
    <>
      <Findings
        trace={trace}
        thrower={thrower}
        nPlusOne={nPlusOne}
        bottleneck={bottleneck}
        deploy={deploy}
        plain={plain}
        onInspect={inspect}
      />
      <LayerBreakdown
        layers={trace.layers}
        active={!plain}
        focus={plain ? null : focusLayer}
        onFocus={setFocusLayer}
      />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Waterfall
          spans={shown}
          plain={plain}
          selectedKey={selected.key}
          focusLayer={plain ? null : focusLayer}
          onSelect={setSelectedKey}
          onInspect={inspect}
          actions={
            <Segmented
              label="มุมมอง"
              value={traceView}
              onChange={setTraceView}
              options={[
                { value: 'framework', label: 'ระดับเฟรมเวิร์ก' },
                { value: 'plain', label: 'ไม่มี adapter' },
              ]}
            />
          }
        />
        <aside
          aria-label="รายละเอียดขั้นตอนที่เลือก"
          className="sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-xl border bg-card max-xl:hidden"
        >
          <StepDetail row={selected} total={trace.duration} plain={plain} />
        </aside>
      </div>
      {!wide && (
        <Drawer open={drawerOpen} onOpenChange={setDrawerOpen} showSwipeHandle>
          <DrawerContent>
            <DrawerTitle className="sr-only">รายละเอียดขั้นตอน</DrawerTitle>
            <div className="overflow-y-auto">
              <StepDetail row={selected} total={trace.duration} plain={plain} />
            </div>
            <div className="border-t p-3">
              <DrawerClose render={<Button variant="outline" size="lg" className="w-full" />}>ปิด</DrawerClose>
            </div>
          </DrawerContent>
        </Drawer>
      )}
    </>
  )
}
