import { Link } from '@tanstack/react-router'
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import type { Bucket, Deploy } from '~/schemas'
import { day, int, ms, time } from '~/lib/format'
import { Card, CardHead, cx } from './common'

const H = 190
const PAD = { top: 24, right: 12, bottom: 24, left: 52 }

function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(640)
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(260, e.contentRect.width)))
    if (ref.current) ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

function niceMax(v: number) {
  if (v <= 0) return 1
  const base = 10 ** Math.floor(Math.log10(v))
  return [1, 2, 3, 4, 5, 8, 10].map((m) => m * base).find((m) => m >= v)!
}

/** ความกว้างราว 1 จุดต่อ 90px เพื่อไม่ให้ป้ายเวลาชนกัน */
function tickIndexes(n: number, width: number) {
  const step = Math.ceil(n / Math.max(2, Math.floor(width / 90)))
  return Array.from({ length: Math.ceil(n / step) }, (_, i) => i * step)
}

type Series = { key: string; label: string; color: string }

type FrameProps = {
  points: { ts: number }[]
  bucketMs: number
  max: number
  format: (n: number) => string
  deploys?: Deploy[]
  threshold?: { value: number; label: string }
  tooltip: (i: number) => ReactNode
  label: string
  children: (g: { x: (i: number) => number; y: (v: number) => number; step: number; hover: number | null }) => ReactNode
}

function Frame({ points, bucketMs, max, format, deploys = [], threshold, tooltip, label, children }: FrameProps) {
  const [ref, width] = useWidth()
  const [hover, setHover] = useState<number | null>(null)
  const inner = width - PAD.left - PAD.right
  const step = inner / points.length
  const x = (i: number) => PAD.left + i * step
  const y = (v: number) => PAD.top + (1 - Math.min(v, max) / max) * (H - PAD.top - PAD.bottom)
  const from = points[0].ts
  const span = bucketMs * points.length

  // deploy ที่อยู่ใกล้กันจนป้ายจะชนกัน รวมเป็นป้ายเดียว
  const marks: { x: number; items: Deploy[] }[] = []
  for (const d of deploys) {
    const at = PAD.left + ((d.ts - from) / span) * inner
    const last = marks.at(-1)
    if (last && at - last.x < 64) last.items.push(d)
    else marks.push({ x: at, items: [d] })
  }

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const i = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - PAD.left) / step)
    setHover(i >= 0 && i < points.length ? i : null)
  }
  const tipLeft = hover === null ? 0 : x(hover) + step / 2
  return (
    <div ref={ref} className="relative">
      <svg
        width={width} height={H} role="img" aria-label={label} tabIndex={0} className="block max-w-full"
        onPointerMove={move} onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
          if (!d) return
          e.preventDefault()
          setHover((h) => Math.min(points.length - 1, Math.max(0, h === null ? points.length - 1 : h + d)))
        }}
      >
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(max * f)} y2={y(max * f)} stroke={f ? 'var(--border)' : 'var(--axis)'} />
            <text x={PAD.left - 8} y={y(max * f) + 4} textAnchor="end" fontSize={11} fill="var(--muted-foreground)" className="tabular-nums">{format(max * f)}</text>
          </g>
        ))}
        {tickIndexes(points.length, inner).map((i) => (
          <text key={i} x={x(i)} y={H - 7} fontSize={11} fill="var(--muted-foreground)" className="tabular-nums">{time(points[i].ts)}</text>
        ))}
        {hover !== null && <rect x={x(hover)} y={PAD.top} width={step} height={H - PAD.top - PAD.bottom} fill="var(--muted)" />}
        {threshold && (
          <g>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(threshold.value)} y2={y(threshold.value)} stroke="var(--muted-foreground)" strokeWidth={1.5} strokeDasharray="6 4" />
            <text x={PAD.left + 4} y={y(threshold.value) - 5} fontSize={11} fill="var(--muted-foreground)">{threshold.label}</text>
          </g>
        )}
        {children({ x, y, step, hover })}
        {marks.map((m) => <line key={m.x} x1={m.x} x2={m.x} y1={PAD.top - 4} y2={H - PAD.bottom} stroke="var(--foreground)" strokeWidth={1} />)}
      </svg>
      {marks.map((m) => {
        const flip = m.x > width - 110
        const cls = cx('bg-foreground text-background absolute top-0 rounded-[3px] px-1.5 text-[11px] leading-5 whitespace-nowrap hover:opacity-80', flip && '-translate-x-full')
        const title = m.items.map((d) => `${d.service} ${d.version} เวลา ${time(d.ts)}`).join('\n')
        const text = `deploy ${m.items[0].version}${m.items.length > 1 ? ` +${m.items.length - 1}` : ''}`
        return (
          <Link key={m.x} to="/deploys/$deployId" params={{ deployId: m.items[0].id }} title={title} className={cls} style={{ left: m.x }}>{text}</Link>
        )
      })}
      {hover !== null && (
        <div
          className="border-border bg-card pointer-events-none absolute top-7 z-20 min-w-36 rounded-md border px-2.5 py-2 text-xs shadow-lg"
          style={tipLeft > width / 2 ? { right: width - tipLeft + step } : { left: tipLeft + step }}
        >
          <p className="text-muted-foreground mb-1 whitespace-nowrap">{day(points[hover].ts)} {time(points[hover].ts)}–{time(points[hover].ts + bucketMs)}</p>
          {tooltip(hover)}
        </div>
      )}
    </div>
  )
}

const TipRow = ({ series: { color, label }, value }: { series: Pick<Series, 'color' | 'label'>; value: string }) => (
  <div className="flex items-center gap-2 whitespace-nowrap">
    <span className="h-0.5 w-3 rounded" style={{ background: color }} />
    <span className="font-semibold tabular-nums">{value}</span>
    <span className="text-muted-foreground">{label}</span>
  </div>
)

const Legend = ({ items }: { items: Series[] }) => (
  <ul className="flex gap-4 text-[13px]">
    {items.map((s) => (
      <li key={s.key} className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: s.color }} />
        {s.label}
      </li>
    ))}
  </ul>
)

function ChartCard({ title, note, legend, head, rows, children }: {
  title: string; note?: string; legend: Series[]; head: string[]; rows: string[][]; children: ReactNode
}) {
  const [table, setTable] = useState(false)
  return (
    <Card>
      <CardHead title={title} note={note}>
        <div className="flex items-center gap-4">
          {legend.length > 1 && <Legend items={legend} />}
          <button type="button" onClick={() => setTable(!table)} className="text-muted-foreground hover:text-foreground text-[13px] underline underline-offset-2">
            {table ? 'ดูกราฟ' : 'ดูตาราง'}
          </button>
        </div>
      </CardHead>
      <div className="px-2 pb-3 sm:px-3">
        {table ? (
          <div className="max-h-[190px] overflow-auto px-2">
            <table className="w-full text-left text-[13px] tabular-nums">
              <thead className="bg-card sticky top-0"><tr>{head.map((h) => <th key={h} className="py-1">{h}</th>)}</tr></thead>
              <tbody>{rows.map((r) => <tr key={r[0]} className="border-border border-t">{r.map((c, i) => <td key={i} className="py-1">{c}</td>)}</tr>)}</tbody>
            </table>
          </div>
        ) : children}
      </div>
    </Card>
  )
}

const OK = { key: 'ok', label: 'สำเร็จ', color: 'var(--bar)' }
const FAIL = { key: 'fail', label: 'ล้มเหลว', color: 'var(--critical)' }
const P95 = { key: 'p95', label: 'p95', color: 'var(--primary)' }
const P50 = { key: 'p50', label: 'p50', color: 'var(--axis)' }

type TimeProps = { buckets: Bucket[]; bucketMs: number; deploys?: Deploy[] }

/** แท่งปลายมนด้านบน ฐานตรง */
const bar = (x: number, y: number, w: number, h: number, r: number) => {
  const q = Math.min(r, h, w / 2)
  return `M${x},${y + h}V${y + q}Q${x},${y} ${x + q},${y}H${x + w - q}Q${x + w},${y} ${x + w},${y + q}V${y + h}Z`
}

export function VolumeChart({ buckets, bucketMs, deploys }: TimeProps) {
  const max = niceMax(Math.max(...buckets.map((b) => b.count)))
  return (
    <ChartCard
      title="จำนวนคำขอ" note={`ต่อ ${bucketMs / 60_000} นาที`} legend={[OK, FAIL]}
      head={['เวลา', 'ทั้งหมด', 'ล้มเหลว']} rows={buckets.map((b) => [time(b.ts), int(b.count), int(b.errors)])}
    >
      <Frame
        points={buckets} bucketMs={bucketMs} max={max} format={int} deploys={deploys} label="กราฟจำนวนคำขอตามเวลา"
        tooltip={(i) => (<>
          <TipRow series={OK} value={int(buckets[i].count - buckets[i].errors)} />
          <TipRow series={FAIL} value={int(buckets[i].errors)} />
        </>)}
      >
        {({ x, y, step }) => buckets.map((b, i) => {
          const w = Math.min(24, step - 2)
          const left = x(i) + (step - w) / 2
          const base = y(0)
          const eh = b.errors ? Math.max(3, base - y(b.errors)) : 0
          const oh = base - y(b.count - b.errors)
          return (
            <g key={b.ts}>
              {oh > 0 && <path d={bar(left, base - oh, w, oh, eh ? 0 : 3)} fill={OK.color} />}
              {eh > 0 && <path d={bar(left, base - oh - 2 - eh, w, eh, 3)} fill={FAIL.color} />}
            </g>
          )
        })}
      </Frame>
    </ChartCard>
  )
}

export function LatencyChart({ buckets, bucketMs, deploys }: TimeProps) {
  const max = niceMax(Math.max(...buckets.map((b) => b.p95 ?? 0)))
  const line = (key: 'p50' | 'p95', x: (i: number) => number, y: (v: number) => number, step: number) => {
    let pen = 'M'
    return buckets.map((b, i) => {
      const v = b[key]
      if (v === null) { pen = 'M'; return '' }
      const s = `${pen}${x(i) + step / 2},${y(v)}`
      pen = 'L'
      return s
    }).join('')
  }
  const val = (v: number | null) => (v === null ? 'ไม่มีข้อมูล' : ms(v))
  return (
    <ChartCard
      title="เวลาตอบสนอง" note="p95 คือเวลาที่คำขอ 95% เสร็จทัน" legend={[P95, P50]}
      head={['เวลา', 'p95', 'p50']} rows={buckets.map((b) => [time(b.ts), val(b.p95), val(b.p50)])}
    >
      <Frame
        points={buckets} bucketMs={bucketMs} max={max} format={(n) => `${int(n)} ms`} deploys={deploys} label="กราฟเวลาตอบสนอง p50 และ p95 ตามเวลา"
        tooltip={(i) => (<><TipRow series={P95} value={val(buckets[i].p95)} /><TipRow series={P50} value={val(buckets[i].p50)} /></>)}
      >
        {({ x, y, step, hover }) => (
          <g fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d={line('p50', x, y, step)} stroke={P50.color} />
            <path d={line('p95', x, y, step)} stroke={P95.color} />
            {hover !== null && buckets[hover].p95 !== null && (
              <circle cx={x(hover) + step / 2} cy={y(buckets[hover].p95!)} r={4.5} fill={P95.color} stroke="var(--card)" />
            )}
          </g>
        )}
      </Frame>
    </ChartCard>
  )
}

export function CountChart({ buckets, bucketMs, deploys }: { buckets: { ts: number; count: number }[]; bucketMs: number; deploys?: Deploy[] }) {
  const max = Math.max(2, niceMax(Math.max(...buckets.map((b) => b.count))))
  return (
    <ChartCard
      title="จำนวนครั้งที่เกิด" note={`ต่อ ${bucketMs / 60_000} นาที ใน 24 ชั่วโมงล่าสุด`} legend={[FAIL]}
      head={['เวลา', 'จำนวน']} rows={buckets.map((b) => [`${day(b.ts)} ${time(b.ts)}`, int(b.count)])}
    >
      <Frame points={buckets} bucketMs={bucketMs} max={max} format={int} deploys={deploys} label="กราฟจำนวนข้อผิดพลาดตามเวลา"
        tooltip={(i) => <TipRow series={{ color: FAIL.color, label: 'ครั้ง' }} value={int(buckets[i].count)} />}>
        {({ x, y, step }) => buckets.map((b, i) => {
          const w = Math.min(24, step - 2)
          return b.count > 0 && <path key={b.ts} d={bar(x(i) + (step - w) / 2, y(b.count), w, y(0) - y(b.count), 3)} fill={FAIL.color} />
        })}
      </Frame>
    </ChartCard>
  )
}

/** เส้นแนวโน้มเล็กในตาราง */
export function Spark({ values, label }: { values: (number | null)[]; label: string }) {
  const max = Math.max(1, ...values.map((v) => v ?? 0))
  const pts = values.flatMap((v, i) => (v === null ? [] : [[2 + (i * 76) / (values.length - 1), 21 - (v / max) * 18] as const]))
  const last = pts.at(-1)
  return (
    <svg width={82} height={24} role="img" aria-label={label} className="overflow-visible">
      <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="var(--axis)" strokeWidth={1.5} strokeLinejoin="round" />
      {last && <circle cx={last[0]} cy={last[1]} r={2.5} fill="var(--primary)" />}
    </svg>
  )
}
