import { useId, useState } from 'react'
import { useWidth } from '~/hooks/use-width'
import { dateTime, time } from '~/lib/format'
import { linear, linePath, timeTicks } from '~/lib/scale'
import { Tip } from './tip'

const PAD = { left: 4, right: 4, top: 18, bottom: 22 }

type ThresholdChartProps = {
  /** The value measured at `ts`, in time order. The gaps don't have to be equal. */
  series: { ts: number; value: number | null }[]
  threshold: number
  format: (v: number) => string
  height?: number
}

const nearest = (series: ThresholdChartProps['series'], ts: number) =>
  series.reduce((best, point) => (Math.abs(point.ts - ts) < Math.abs(best.ts - ts) ? point : best))

/** The last 24 hours against the limit. The part above the limit is red. */
export function ThresholdChart({ series, threshold, format, height = 116 }: ThresholdChartProps) {
  const id = useId()
  const [ref, width] = useWidth<HTMLDivElement>(700)
  /** The time under the pointer. */
  const [hover, setHover] = useState<number | null>(null)
  const latest = series.at(-1)!
  const domain = [series[0].ts, latest.ts] as const
  const peak = Math.max(...series.map((s) => s.value ?? 0))
  // A limit far above the real values must not flatten the line
  const max = Math.max(peak * 1.1, Math.min(threshold * 1.25, peak * 3), 1e-6)
  const x = linear(domain, PAD.left, width - PAD.right)
  const y = linear([0, max], height - PAD.bottom, PAD.top)
  const line = linePath(series.map(({ ts, value }) => (value === null ? null : [x.at(ts), y.at(value)])))
  // The chart has no margin for a label that is centered on its edge
  const ticks = timeTicks(domain, width).filter((t) => x.at(t) > 20 && x.at(t) < width - 20)
  const limit = y.at(threshold)
  const visible = limit >= PAD.top - 1
  // Mark the latest value when nothing is hovered
  const marked = hover === null ? latest : nearest(series, hover)
  return (
    <div
      ref={ref}
      className="relative overflow-x-clip"
      style={{ height }}
      onPointerMove={(e) => setHover(x.invert(e.clientX - e.currentTarget.getBoundingClientRect().left))}
      onPointerLeave={() => setHover(null)}
    >
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={`Last 24 hours. Highest ${format(peak)}, limit ${format(threshold)}`}
        className="absolute inset-0 text-xs tabular-nums"
      >
        <defs>
          <clipPath id={`${id}-over`}>
            <rect width={width} height={Math.max(0, limit)} />
          </clipPath>
        </defs>
        <line x1={PAD.left} x2={width - PAD.right} y1={y.at(0)} y2={y.at(0)} stroke="var(--axis)" />
        {ticks.map((t) => (
          <text key={t} x={x.at(t)} y={height - 5} textAnchor="middle" fill="var(--muted-foreground)">
            {time(t)}
          </text>
        ))}
        <g fill="none" strokeWidth={1.75} strokeLinejoin="bevel" strokeLinecap="square">
          <path d={line} stroke="var(--dot)" />
          <path d={line} stroke="var(--critical)" strokeWidth={2.25} clipPath={`url(#${id}-over)`} />
        </g>
        <line
          x1={PAD.left}
          x2={width - PAD.right}
          y1={visible ? limit : PAD.top}
          y2={visible ? limit : PAD.top}
          stroke="var(--foreground)"
          strokeDasharray="5 4"
          opacity={visible ? 0.7 : 0.25}
        />
        <text
          x={PAD.left}
          y={(visible ? limit : PAD.top) - 6}
          fill="var(--muted-foreground)"
          stroke="var(--card)"
          strokeWidth={4}
          paintOrder="stroke"
        >
          Limit {format(threshold)}
          {!visible && ' (far above every value)'}
        </text>
        {marked.value !== null && (
          <rect
            x={x.at(marked.ts) - 4}
            y={y.at(marked.value) - 4}
            width={8}
            height={8}
            fill={marked.value > threshold ? 'var(--critical)' : 'var(--foreground)'}
            stroke="var(--card)"
            strokeWidth={2}
          />
        )}
      </svg>
      {hover !== null && (
        <Tip x={x.at(marked.ts)} y={PAD.top} width={width}>
          <p className="text-muted-foreground">{dateTime(marked.ts)}</p>
          <p className="font-medium">{marked.value === null ? 'Not enough data' : format(marked.value)}</p>
        </Tip>
      )}
    </div>
  )
}
