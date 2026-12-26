import type { Deploy } from '@vitthas/contracts'
import { useState } from 'react'
import { useWidth } from '~/hooks/use-width'
import { day, int, time } from '~/lib/format'
import { linear, niceMax, timeTicks } from '~/lib/scale'
import { DeployMarkers } from './deploy-markers'
import { Tip } from './tip'

const PAD = { left: 36, right: 18, top: 32, bottom: 24 }

type CountChartProps = {
  buckets: { ts: number; count: number }[]
  bucketMs: number
  deploys?: Deploy[]
  label: string
  height?: number
}

/** How many times something happened over time. */
export function CountChart({ buckets, bucketMs, deploys = [], label, height = 190 }: CountChartProps) {
  const [ref, width] = useWidth<HTMLDivElement>(800)
  const [hover, setHover] = useState<number | null>(null)
  const from = buckets[0].ts
  const to = from + bucketMs * buckets.length
  const max = Math.max(2, niceMax(Math.max(...buckets.map((b) => b.count))))
  const x = linear([from, to], PAD.left, width - PAD.right)
  const y = linear([0, max], height - PAD.bottom, PAD.top)
  // The data can change under the pointer, so the hovered bar may no longer exist
  const hovered = hover === null ? undefined : buckets[hover]
  const total = buckets.reduce((s, b) => s + b.count, 0)
  return (
    <div
      ref={ref}
      className="relative overflow-x-clip"
      style={{ height }}
      onPointerMove={(e) => {
        const i = Math.floor(
          (x.invert(e.clientX - e.currentTarget.getBoundingClientRect().left) - from) / bucketMs,
        )
        setHover(buckets[i] ? i : null)
      }}
      onPointerLeave={() => setHover(null)}
    >
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={`${label}: ${int(total)} in total`}
        className="absolute inset-0 text-xs tabular-nums"
      >
        {[0, max / 2, max].map((v) => (
          <g key={v}>
            <line
              x1={PAD.left}
              x2={width - PAD.right}
              y1={y.at(v)}
              y2={y.at(v)}
              stroke={v ? 'var(--border)' : 'var(--axis)'}
            />
            {Number.isInteger(v) && (
              <text x={PAD.left - 8} y={y.at(v) + 4} textAnchor="end" fill="var(--muted-foreground)">
                {v}
              </text>
            )}
          </g>
        ))}
        {timeTicks([from, to], width - PAD.left - PAD.right).map((t) => (
          <text key={t} x={x.at(t)} y={height - 6} textAnchor="middle" fill="var(--muted-foreground)">
            {time(t)}
          </text>
        ))}
        {hovered && (
          <rect
            x={x.at(hovered.ts)}
            y={PAD.top}
            width={x.at(from + bucketMs) - x.at(from)}
            height={height - PAD.top - PAD.bottom}
            fill="var(--muted)"
          />
        )}
        {buckets.map((b) => {
          const w = Math.max(1, x.at(b.ts + bucketMs) - x.at(b.ts) - 2)
          return (
            b.count > 0 && (
              <rect
                key={b.ts}
                x={x.at(b.ts) + 1}
                y={y.at(b.count)}
                width={w}
                height={y.at(0) - y.at(b.count)}
                fill="var(--critical)"
              />
            )
          )
        })}
      </svg>
      <DeployMarkers deploys={deploys} x={x.at} width={width} height={height - PAD.bottom} />
      {hovered && (
        <Tip x={x.at(hovered.ts + bucketMs)} y={PAD.top + 24} width={width}>
          <p className="text-muted-foreground">
            {day(hovered.ts)} {time(hovered.ts)}–{time(hovered.ts + bucketMs)}
          </p>
          <p>
            <span className="font-medium">{int(hovered.count)}</span> {hovered.count === 1 ? 'time' : 'times'}
          </p>
        </Tip>
      )}
    </div>
  )
}
