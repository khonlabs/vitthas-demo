import { useNavigate } from '@tanstack/react-router'
import type { Bucket, Deploy, Points } from '@vitthas/contracts'
import { type PointerEvent, useCallback, useMemo, useRef, useState } from 'react'
import { useAnimatedDomain } from '~/hooks/use-animated-domain'
import { useWidth } from '~/hooks/use-width'
import { count, int, ms, time, timeSec } from '~/lib/format'
import {
  barPath,
  LATENCY_DOMAIN,
  LATENCY_TICKS,
  linear,
  linePath,
  log,
  niceMax,
  timeTicks,
} from '~/lib/scale'
import { useProject } from '~/lib/scope'
import { DeployMarkers } from './deploy-markers'
import { RequestCloudCanvas } from './request-cloud-canvas'
import { Tip } from './tip'

const PAD = { left: 52, right: 40, top: 32 }
const AXIS = 24
const VOLUME = 44
const GAP = 12
const DRAG_MIN = 5

/** Without min or max, that side has no limit. */
export type Region = { from: number; to: number; min?: number; max?: number }
type Rect = { x0: number; x1: number; y0: number; y1: number }

type RequestCloudProps = {
  points?: Points
  buckets: Bucket[]
  bucketMs: number
  deploys: Deploy[]
  height?: number
  focusRoute?: string
  /** The current selection, kept visible on the chart. */
  region?: Region
  onSelectRegion: (region: Region) => void
}

/**
 * Each dot is one request. The vertical axis is response time on a log scale, with request counts below on the same time axis.
 * Click a dot to open its trace, or drag to select the requests in an area.
 */
export function RequestCloud({
  points,
  buckets,
  bucketMs,
  deploys,
  height = 330,
  focusRoute,
  region,
  onSelectRegion,
}: RequestCloudProps) {
  const navigate = useNavigate()
  const [ref, width] = useWidth<HTMLDivElement>(900)
  const from = buckets[0].ts
  const to = from + bucketMs * buckets.length
  const domain = useAnimatedDomain(from, to)
  const [cursor, setCursor] = useState<{ x: number; y: number; touch: boolean } | null>(null)
  const [draft, setDraft] = useState<Rect | null>(null)
  const start = useRef<{ x: number; y: number } | null>(null)

  const plotBottom = height - AXIS - VOLUME - GAP
  const volumeBottom = height - AXIS
  const x = useMemo(() => linear(domain, PAD.left, width - PAD.right), [domain, width])
  const y = useMemo(() => log(LATENCY_DOMAIN, plotBottom, PAD.top), [plotBottom])

  const nearest = useCallback(
    (at: { x: number; y: number; touch: boolean }) => {
      if (!points) return null
      let best = -1
      let bestDistance = (at.touch ? 26 : 12) ** 2
      for (let i = 0; i < points.ts.length; i++) {
        const dx = x.at(points.ts[i]) - at.x
        if (dx * dx > bestDistance) continue
        const dy = y.at(points.duration[i]) - at.y
        const d = dx * dx + dy * dy
        if (d < bestDistance) {
          best = i
          bestDistance = d
        }
      }
      return best < 0 ? null : best
    },
    [points, x, y],
  )
  const hovered = cursor && !draft ? nearest(cursor) : null

  const locate = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - box.left, y: e.clientY - box.top, touch: e.pointerType === 'touch' }
  }
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as Element).closest('a')) return
    start.current = locate(e)
    if (e.pointerType !== 'touch') e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const at = locate(e)
    setCursor(at)
    const origin = start.current
    if (!origin || at.touch) return
    if (!draft && Math.hypot(at.x - origin.x, at.y - origin.y) < DRAG_MIN) return
    const clampX = (v: number) => Math.min(width - PAD.right, Math.max(PAD.left, v))
    const clampY = (v: number) => Math.min(plotBottom, Math.max(PAD.top, v))
    const [x0, x1] = [clampX(origin.x), clampX(at.x)].sort((a, b) => a - b)
    const [y0, y1] = [clampY(origin.y), clampY(at.y)].sort((a, b) => a - b)
    setDraft({ x0, x1, y0, y1 })
  }
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const origin = start.current
    start.current = null
    if (draft) {
      setDraft(null)
      if (draft.x1 - draft.x0 < DRAG_MIN || draft.y1 - draft.y0 < DRAG_MIN) return
      onSelectRegion({
        from: Math.round(x.invert(draft.x0)),
        to: Math.round(x.invert(draft.x1)),
        // Dots beyond the axis are drawn at its edge, so dragging to the edge means no limit
        min: draft.y1 >= plotBottom ? undefined : Math.floor(y.invert(draft.y1)),
        max: draft.y0 <= PAD.top ? undefined : Math.ceil(y.invert(draft.y0)),
      })
      return
    }
    const hit = origin && nearest(locate(e))
    if (points && hit != null) void navigate({ to: '/traces/$traceId', params: { traceId: points.id[hit] } })
  }

  const rect = draft ?? (region && toRect(region, x.at, y.at))
  const bucketIndex = cursor ? Math.floor((x.invert(cursor.x) - from) / bucketMs) : -1
  const bucket = buckets[bucketIndex]

  return (
    <div
      ref={ref}
      className="relative touch-pan-y overflow-x-clip select-none"
      style={{ height, cursor: hovered !== null ? 'pointer' : 'crosshair' }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        start.current = null
        setDraft(null)
      }}
      onPointerLeave={() => setCursor(null)}
    >
      <svg width={width} height={height} aria-hidden className="absolute inset-0 text-[12px] tabular-nums">
        {LATENCY_TICKS.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y.at(v)} y2={y.at(v)} stroke="var(--border)" />
            <text x={PAD.left - 8} y={y.at(v) + 4} textAnchor="end" fill="var(--muted-foreground)">
              {v >= 1000 ? `${v / 1000} s` : `${v} ms`}
            </text>
          </g>
        ))}
        <line x1={PAD.left} x2={width - PAD.right} y1={volumeBottom} y2={volumeBottom} stroke="var(--axis)" />
        {timeTicks(domain, width - PAD.left - PAD.right).map((t) => (
          <text key={t} x={x.at(t)} y={height - 6} textAnchor="middle" fill="var(--muted-foreground)">
            {time(t)}
          </text>
        ))}
        {bucket && !draft && (
          <rect
            x={x.at(bucket.ts)}
            y={volumeBottom - VOLUME}
            width={x.at(bucket.ts + bucketMs) - x.at(bucket.ts)}
            height={VOLUME}
            fill="var(--muted)"
          />
        )}
        <VolumeBars buckets={buckets} bucketMs={bucketMs} x={x.at} bottom={volumeBottom} />
      </svg>
      {points && (
        <RequestCloudCanvas
          points={points}
          x={x.at}
          y={y.at}
          width={width}
          height={height}
          focusRoute={focusRoute}
        />
      )}
      <P95Line buckets={buckets} bucketMs={bucketMs} x={x.at} y={y.at} width={width} height={height} />
      <DeployMarkers deploys={deploys} x={x.at} width={width} height={volumeBottom} />
      {rect && (
        <div
          className="pointer-events-none absolute rounded-sm border border-primary bg-primary/10"
          style={{ left: rect.x0, top: rect.y0, width: rect.x1 - rect.x0, height: rect.y1 - rect.y0 }}
        />
      )}
      {draft && points && (
        <Tip x={draft.x1} y={draft.y0} width={width}>
          <span className="font-medium">{count(countIn(points, draft, x.at, y.at), 'request')}</span>
        </Tip>
      )}
      {points && hovered !== null && (
        <PointTip points={points} index={hovered} x={x.at} y={y.at} width={width} />
      )}
      {hovered === null && !draft && bucket && cursor && !cursor.touch && (
        <Tip x={cursor.x} y={cursor.y} width={width}>
          <p className="text-muted-foreground">
            {time(bucket.ts)}–{time(bucket.ts + bucketMs)}
          </p>
          <p>
            <span className="font-medium">{count(bucket.count, 'request')}</span>
            {bucket.errors > 0 && <span className="text-critical-ink">, {int(bucket.errors)} failed</span>}
          </p>
          {bucket.p95 !== null && (
            <p>
              p95 <span className="font-medium">{ms(bucket.p95)}</span>
            </p>
          )}
        </Tip>
      )}
    </div>
  )
}

type Scale = (v: number) => number

const toRect = (r: Region, x: Scale, y: Scale): Rect => ({
  x0: x(r.from),
  x1: x(r.to),
  y0: y(r.max ?? Number.POSITIVE_INFINITY),
  y1: y(r.min ?? 0),
})

function countIn(points: Points, r: Rect, x: Scale, y: Scale) {
  let n = 0
  for (let i = 0; i < points.ts.length; i++) {
    const px = x(points.ts[i])
    const py = y(points.duration[i])
    if (px >= r.x0 && px <= r.x1 && py >= r.y0 && py <= r.y1) n++
  }
  return n
}

function VolumeBars({
  buckets,
  bucketMs,
  x,
  bottom,
}: {
  buckets: Bucket[]
  bucketMs: number
  x: Scale
  bottom: number
}) {
  const max = niceMax(Math.max(...buckets.map((b) => b.count)))
  const h = (n: number) => (n / max) * VOLUME
  return buckets.map((b) => {
    const left = x(b.ts) + 1
    const w = Math.max(1, x(b.ts + bucketMs) - x(b.ts) - 2)
    const failed = b.errors ? Math.max(2, h(b.errors)) : 0
    const ok = h(b.count - b.errors)
    return (
      <g key={b.ts}>
        {ok > 0 && <path d={barPath(left, bottom - ok, w, ok, failed ? 0 : 2.5)} fill="var(--bar)" />}
        {failed > 0 && <path d={barPath(left, bottom - ok - 1 - failed, w, failed)} fill="var(--critical)" />}
      </g>
    )
  })
}

type P95LineProps = { buckets: Bucket[]; bucketMs: number; x: Scale; y: Scale; width: number; height: number }

function P95Line({ buckets, bucketMs, x, y, width, height }: P95LineProps) {
  const d = linePath(buckets.map((b) => (b.p95 === null ? null : [x(b.ts + bucketMs / 2), y(b.p95)])))
  const last = buckets.findLast((b) => b.p95 !== null)
  return (
    <svg
      width={width}
      height={height}
      aria-hidden
      className="pointer-events-none absolute inset-0 text-[12px]"
    >
      <g fill="none" strokeLinejoin="round" strokeLinecap="round">
        <path d={d} stroke="var(--background)" strokeWidth={5} opacity={0.8} />
        <path d={d} stroke="var(--foreground)" strokeWidth={1.75} />
      </g>
      {last && (
        <text
          x={x(last.ts + bucketMs / 2) + 7}
          y={y(last.p95!) + 4}
          fill="var(--foreground)"
          fontWeight={600}
          stroke="var(--background)"
          strokeWidth={4}
          paintOrder="stroke"
        >
          p95
        </text>
      )}
    </svg>
  )
}

function PointTip({
  points,
  index,
  x,
  y,
  width,
}: {
  points: Points
  index: number
  x: Scale
  y: Scale
  width: number
}) {
  const { routes } = useProject()
  // A route called for the first time just now may not be in the loaded list yet
  const route = routes.find((r) => r.id === points.routes[points.route[index]])
  const [px, py] = [x(points.ts[index]), y(points.duration[index])]
  const failed = points.failed[index]
  return (
    <>
      <span
        className="pointer-events-none absolute size-3.5 -translate-1/2 rounded-full border-2 border-foreground"
        style={{ left: px, top: py }}
      />
      <Tip x={px} y={py} width={width}>
        <p className="font-mono font-medium">{route ? `${route.method} ${route.path}` : 'New route'}</p>
        <p>
          <span className="font-medium">{ms(points.duration[index])}</span>{' '}
          {failed && <span className="text-critical-ink">failed </span>}
          <span className="text-muted-foreground">at {timeSec(points.ts[index])}</span>
        </p>
      </Tip>
    </>
  )
}
