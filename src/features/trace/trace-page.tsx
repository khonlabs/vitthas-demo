import { useSuspenseQuery } from '@tanstack/react-query'
import { useParams } from '@tanstack/react-router'
import { useState } from 'react'
import { RouteName, StatusCode } from '~/components/badges'
import { CopyButton } from '~/components/copy-button'
import { BackLink, PageHeader } from '~/components/page'
import { Segmented } from '~/components/segmented'
import { Drawer, DrawerContent, DrawerTitle } from '~/components/ui/drawer'
import { useMediaQuery } from '~/hooks/use-media-query'
import { dateTime, ms, times } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import { findBottleneck, findNPlusOne, withoutAdapter } from '~/lib/span-tree'
import type { Layer, Span } from '~/schemas'
import { useUi } from '~/stores/ui'

import { Findings } from './findings'
import { LayerBreakdown } from './layer-breakdown'
import { SpanDetail } from './span-detail'
import { Waterfall } from './waterfall'

/** ช้ากว่าค่ากลางเกินเท่านี้จึงควรพูดถึง */
const SLOW_RATIO = 1.5

export function TracePage() {
  const { project } = useScope()
  const { traceId } = useParams({ from: '/traces/$traceId' })
  const { data } = useSuspenseQuery(queries.trace(project, traceId))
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
  const [selectedId, setSelectedId] = useState((thrower ?? nPlusOne?.spans[0] ?? bottleneck ?? spans[0]).id)
  const selected = visibleAncestor(selectedId, spans, shown)
  const [focusLayer, setFocusLayer] = useState<Layer | null>(null)

  const wide = useMediaQuery('(min-width: 80rem)', true)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const inspect = (id: string) => {
    setSelectedId(id)
    if (!wide) setDrawerOpen(true)
  }

  return (
    <>
      <PageHeader
        back={<BackLink to="/requests">คำขอ</BackLink>}
        title={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <RouteName method={trace.method} path={trace.path} className="text-[1.5rem]" />
            <StatusCode method={trace.method} status={trace.status} />
          </span>
        }
        note={
          <>
            ใช้เวลา <strong className="font-semibold text-foreground">{ms(trace.duration)}</strong>
            {ratio >= SLOW_RATIO && <> ช้ากว่าค่ากลางของ route นี้ {times(ratio)}</>} เมื่อ {dateTime(trace.ts)} น.
          </>
        }
        actions={
          <CopyButton text={trace.id} size="lg">
            <span className="font-mono text-[13px]">{trace.id.slice(0, 8)}</span>
          </CopyButton>
        }
      />
      <Findings
        trace={trace}
        thrower={thrower}
        nPlusOne={nPlusOne}
        bottleneck={bottleneck}
        deploy={deploy}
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
          selectedId={selected.id}
          focusLayer={plain ? null : focusLayer}
          onSelect={setSelectedId}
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
          <SpanDetail span={selected} total={trace.duration} plain={plain} />
        </aside>
      </div>
      {!wide && (
        <Drawer open={drawerOpen} onOpenChange={setDrawerOpen} showSwipeHandle>
          <DrawerContent>
            <DrawerTitle className="sr-only">รายละเอียดขั้นตอน</DrawerTitle>
            <div className="overflow-y-auto">
              <SpanDetail span={selected} total={trace.duration} plain={plain} />
            </div>
          </DrawerContent>
        </Drawer>
      )}
    </>
  )
}

/** span ที่เลือกอาจถูกซ่อนเมื่อสลับมุมมอง ให้ไปที่บรรพบุรุษที่ยังเห็นอยู่ */
function visibleAncestor(id: string, all: Span[], shown: Span[]) {
  const visible = new Map(shown.map((s) => [s.id, s]))
  const byId = new Map(all.map((s) => [s.id, s]))
  let span = byId.get(id)
  while (span && !visible.has(span.id)) span = span.parentId ? byId.get(span.parentId) : undefined
  return span ?? all[0]
}
