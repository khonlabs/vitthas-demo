import type { Layer, Span } from '@vitthas/contracts'
import { cn } from 'cn'
import { Minus, Plus, ScanSearch } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { type KeyboardEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Button } from '~/components/ui/button'
import { Kbd } from '~/components/ui/kbd'
import { useAnimatedDomain } from '~/hooks/use-animated-domain'
import { useWidth } from '~/hooks/use-width'
import { ms } from '~/lib/format'
import type { Domain } from '~/lib/scale'
import { niceStep } from '~/lib/scale'
import { allRows, closestRow, isOpen, type Row, toRows } from '~/lib/span-tree'
import { Minimap } from './minimap'
import { isZoomed, panWindow, windowOf, zoomWindow } from './time-window'
import { ROW_GRID, spanOf, WaterfallRow } from './waterfall-row'

/** ลึกเกินกี่ระดับจึงลดระยะย่อหน้าลง ให้ชื่อขั้นตอนเหลือที่พออ่าน */
const DEEP = 6

type WaterfallProps = {
  spans: Span[]
  plain: boolean
  /** key ของแถวใน span-tree */
  selectedKey: string
  focusLayer: Layer | null
  actions: ReactNode
  /** เลื่อนไปที่ขั้นตอนด้วยคีย์บอร์ด */
  onSelect: (key: string) => void
  /** กดเลือกเพื่อดูรายละเอียด */
  onInspect: (key: string) => void
}

export function Waterfall({
  spans,
  plain,
  selectedKey,
  focusLayer,
  actions,
  onSelect,
  onInspect,
}: WaterfallProps) {
  const treeId = useId()
  const treeRef = useRef<HTMLDivElement>(null)
  const total = spans[0].duration
  const [view, setView] = useState<Domain>([0, total])
  const domain = useAnimatedDomain(view[0], view[1])
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set())
  const rows = useMemo(() => toRows(spans, toggled), [spans, toggled])

  const all = useMemo(() => allRows(spans), [spans])
  const deep = all.some((row) => row.depth > DEEP)
  const selected = closestRow(selectedKey, all, rows)
  const current = rows.indexOf(selected)

  const toggle = (key: string) => {
    const next = new Set(toggled)
    if (!next.delete(key)) next.add(key)
    setToggled(next)
    // แถวที่เลือกอาจเพิ่งถูกพับไป รายละเอียดจึงต้องย้ายตามแถวที่ยังเห็น
    onSelect(closestRow(selectedKey, all, toRows(spans, next)).key)
  }
  const zoomTo = (row: Row) => {
    const span = spanOf(row)
    const end = row.kind === 'repeat' ? row.end : span.start + span.duration
    setView(windowOf(span.start, end - span.start, total))
  }
  const rowId = (row: Row) => `${treeId}-${row.key}`
  const moveTo = (index: number) => {
    const row = rows[index]
    if (!row) return
    onSelect(row.key)
    document.getElementById(rowId(row))?.scrollIntoView({ block: 'nearest' })
  }

  const onKeyDown = (e: KeyboardEvent) => {
    const row = selected
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const expandable = row.kind === 'repeat' || row.hasChildren
    const open = isOpen(row, toggled)
    const toParent = () => moveTo(rows.findIndex((r) => r.key === row.parent))
    const actionsByKey: Record<string, () => void> = {
      ArrowDown: () => moveTo(current + 1),
      ArrowUp: () => moveTo(current - 1),
      Home: () => moveTo(0),
      End: () => moveTo(rows.length - 1),
      ArrowRight: () => (expandable && !open ? toggle(row.key) : expandable && moveTo(current + 1)),
      ArrowLeft: () => (expandable && open ? toggle(row.key) : toParent()),
      Enter: () => zoomTo(row),
      ' ': () => onInspect(row.key),
      Escape: () => setView([0, total]),
    }
    const action = actionsByKey[e.key]
    if (!action) return
    e.preventDefault()
    action()
  }

  // ต้องใช้ listener ที่ไม่ passive เพื่อกันไม่ให้หน้าเว็บซูมหรือเลื่อนไปด้วย
  useEffect(() => {
    const tree = treeRef.current
    if (!tree) return
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        const track = tree.querySelector('[data-track]')!.getBoundingClientRect()
        const anchor = Math.min(1, Math.max(0, (e.clientX - track.left) / track.width))
        setView((v) => zoomWindow(v, Math.exp(e.deltaY * 0.008), total, anchor))
      } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault()
        setView((v) => panWindow(v, e.deltaX * 0.0015, total))
      }
    }
    tree.addEventListener('wheel', onWheel, { passive: false })
    return () => tree.removeEventListener('wheel', onWheel)
  }, [total])

  const zoomed = isZoomed(view, total)
  return (
    <section aria-label="ลำดับการทำงาน" className="min-w-0">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h2 className="text-[17px] leading-snug font-semibold">ลำดับการทำงาน</h2>
          <p className="text-[13px] text-muted-foreground">
            {plain ? 'เห็นเฉพาะ HTTP และฐานข้อมูล เหมือน trace ที่ไม่มี adapter' : 'ชื่อขั้นตอนตรงกับโค้ดที่เขียนจริง'}
          </p>
        </div>
        {actions}
      </div>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <Minimap spans={spans} total={total} plain={plain} view={domain} onChange={setView} />
        </div>
        <div className="flex max-sm:hidden">
          <Button
            variant="ghost"
            size="icon-lg"
            aria-label="ซูมออก"
            focusableWhenDisabled
            disabled={!zoomed}
            onClick={() => setView(zoomWindow(view, 2, total))}
          >
            <Minus aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon-lg"
            aria-label="ซูมเข้า"
            onClick={() => setView(zoomWindow(view, 0.5, total))}
          >
            <Plus aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon-lg"
            aria-label="ดูทั้งคำขอ"
            focusableWhenDisabled
            disabled={!zoomed}
            onClick={() => setView([0, total])}
          >
            <ScanSearch aria-hidden />
          </Button>
        </div>
      </div>
      <div
        ref={treeRef}
        role="tree"
        aria-label="ขั้นตอนของคำขอ"
        aria-activedescendant={rowId(selected)}
        tabIndex={0}
        onKeyDown={onKeyDown}
        className={cn(
          'mt-3 rounded-md outline-none [--indent:0.5rem] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background',
          !deep && 'sm:[--indent:0.875rem]',
        )}
      >
        <Ruler domain={domain} />
        <AnimatePresence initial={false}>
          {rows.map((row, i) => {
            const { service, layer } = spanOf(row)
            return (
              <WaterfallRow
                key={row.key}
                id={rowId(row)}
                row={row}
                domain={domain}
                plain={plain}
                open={isOpen(row, toggled)}
                selected={i === current}
                dimmed={focusLayer !== null && layer !== focusLayer}
                service={i === 0 || spanOf(rows[i - 1]).service !== service ? service : undefined}
                onToggle={() => toggle(row.key)}
                onSelect={() => onInspect(row.key)}
                onZoom={() => zoomTo(row)}
              />
            )
          })}
        </AnimatePresence>
      </div>
      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted-foreground pointer-coarse:hidden">
        <span>
          <Kbd>↑</Kbd> <Kbd>↓</Kbd> เลื่อน
        </span>
        <span>
          <Kbd>←</Kbd> <Kbd>→</Kbd> พับหรือกาง
        </span>
        <span>
          <Kbd>↵</Kbd> หรือดับเบิลคลิกเพื่อซูม
        </span>
        <span>
          <Kbd>esc</Kbd> ดูทั้งคำขอ
        </span>
      </p>
    </section>
  )
}

/** ระยะห่างขั้นต่ำของป้ายเวลา หน่วยเป็นพิกเซล */
const TICK_GAP = 80

function Ruler({ domain: [from, to] }: { domain: Domain }) {
  const [ref, width] = useWidth<HTMLDivElement>(360)
  const step = niceStep((to - from) / Math.max(1, Math.floor(width / TICK_GAP)))
  const ticks: number[] = []
  for (let t = Math.ceil(from / step) * step; t < to - step * 0.3; t += step) ticks.push(t)
  return (
    <div aria-hidden className={`${ROW_GRID} h-7 text-xs text-muted-foreground tabular-nums`}>
      <span className="self-center pl-2 max-sm:hidden">ขั้นตอน</span>
      <div ref={ref} data-track className="relative overflow-hidden max-sm:col-span-2">
        {ticks.map((t) => (
          <span
            key={t}
            className="absolute inset-y-0 flex items-center border-l pl-1.5 whitespace-nowrap"
            style={{ left: `${((t - from) / (to - from)) * 100}%` }}
          >
            {t === 0 ? '0' : ms(t)}
          </span>
        ))}
      </div>
      <span className="self-center pr-2 text-right max-sm:hidden">เวลา</span>
    </div>
  )
}
