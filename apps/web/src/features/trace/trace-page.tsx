import { useSuspenseQuery } from '@tanstack/react-query'
import { useParams } from '@tanstack/react-router'
import type { Layer, TraceDetail, TraceSummary } from '@vitthas/contracts'
import { ListTree } from 'lucide-react'
import { useState } from 'react'
import { RouteName, StatusCode } from '~/components/badges'
import { CopyButton } from '~/components/copy-button'
import { LayerBar, LayerLegend } from '~/components/layers'
import { PageHeader, Section, TextLink } from '~/components/page'
import { Segmented } from '~/components/segmented'
import { EmptyState } from '~/components/states'
import { Button } from '~/components/ui/button'
import { Drawer, DrawerClose, DrawerContent, DrawerTitle } from '~/components/ui/drawer'
import { useMediaQuery } from '~/hooks/use-media-query'
import { dateTime, ms, times } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import {
  allRows,
  closestRow,
  endOf,
  findBottleneck,
  findNPlusOne,
  queuedJobs,
  withoutAdapter,
} from '~/lib/span-tree'
import { useUi } from '~/stores/ui'
import { Findings } from './findings'
import { LayerBreakdown } from './layer-breakdown'
import { StepDetail } from './span-detail'
import { Waterfall } from './waterfall'
import { spanOf } from './waterfall-row'

/** Only mention being slower than the median beyond this. */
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
      title={
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <RouteName method={trace.method} path={trace.path} className="text-[1.375rem]" />
          <StatusCode {...trace} />
        </span>
      }
      note={
        <>
          Took <strong className="font-semibold text-foreground">{ms(trace.duration)}</strong>
          {ratio >= SLOW_RATIO && `, ${times(ratio)} the median of ${ms(routeP50)} for this route,`} on{' '}
          {dateTime(trace.ts)}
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

/** Every request is counted and summarized, but spans exist only if the policy kept them and they haven't expired. */
const SummaryOnly = ({ trace }: { trace: TraceSummary }) => (
  <>
    <Section title="Where the time goes">
      <LayerBar layers={trace.layers} className="h-7 rounded-lg" />
      <LayerLegend />
    </Section>
    <EmptyState
      icon={ListTree}
      title="Only a summary of this request was kept"
      action={
        <TextLink to="/connect" hash="sampling">
          Choose which traces to keep
        </TextLink>
      }
    >
      Its steps were not kept by your sampling settings, or they have expired.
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
  // N+1 and errors explain more, so only look for a bottleneck when there is neither
  const bottleneck = thrower || nPlusOne || ratio < SLOW_RATIO ? null : findBottleneck(spans)
  const [selectedKey, setSelectedKey] = useState(
    thrower?.id ?? nPlusOne?.key ?? bottleneck?.id ?? spans[0].id,
  )
  const selected = closestRow(selectedKey, allRows(spans), allRows(shown))
  const total = endOf(spans)
  const within = (queuedJobs(spans)(spanOf(selected).id) ?? trace).duration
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
          total={total}
          plain={plain}
          selectedKey={selected.key}
          focusLayer={plain ? null : focusLayer}
          onSelect={setSelectedKey}
          onInspect={inspect}
          actions={
            <Segmented
              label="View"
              value={traceView}
              onChange={setTraceView}
              options={[
                { value: 'framework', label: 'With adapter' },
                { value: 'plain', label: 'Without adapter' },
              ]}
            />
          }
        />
        <aside
          aria-label="Details of the selected step"
          className="sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-xl border bg-card max-xl:hidden"
        >
          <StepDetail row={selected} total={total} within={within} plain={plain} />
        </aside>
      </div>
      {!wide && (
        <Drawer open={drawerOpen} onOpenChange={setDrawerOpen} showSwipeHandle>
          <DrawerContent>
            <DrawerTitle className="sr-only">Step details</DrawerTitle>
            <div className="overflow-y-auto">
              <StepDetail row={selected} total={total} within={within} plain={plain} />
            </div>
            <div className="border-t p-3">
              <DrawerClose render={<Button variant="outline" size="lg" className="w-full" />}>
                Close
              </DrawerClose>
            </div>
          </DrawerContent>
        </Drawer>
      )}
    </>
  )
}
