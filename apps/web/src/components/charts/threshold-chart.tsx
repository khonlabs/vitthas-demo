import { useId, useState } from 'react'
import { useWidth } from '~/hooks/use-width'
import { dateTime, time } from '~/lib/format'
import { linear, linePath, timeTicks } from '~/lib/scale'
import { Tip } from './tip'

const PAD = { left: 4, right: 4, top: 18, bottom: 22 }

type ThresholdChartProps = {
  series: { ts: number; value: number | null }[]
  windowMs: number
  threshold: number
  format: (v: number) => string
  height?: number
}

/** ค่าตลอด 24 ชั่วโมงเทียบกับเกณฑ์ ส่วนที่เกินเกณฑ์เป็นสีแดง */
export function ThresholdChart({ series, windowMs, threshold, format, height = 116 }: ThresholdChartProps) {
  const id = useId()
  const [ref, width] = useWidth<HTMLDivElement>(700)
  const [hover, setHover] = useState<number | null>(null)
  const from = series[0].ts
  const to = from + windowMs * series.length
  const peak = Math.max(...series.map((s) => s.value ?? 0))
  // เกณฑ์ที่สูงกว่าค่าจริงมากไม่ควรกดเส้นจนแบน
  const max = Math.max(peak * 1.1, Math.min(threshold * 1.25, peak * 3), 1e-6)
  const x = linear([from, to], PAD.left, width - PAD.right)
  const y = linear([0, max], height - PAD.bottom, PAD.top)
  const line = linePath(
    series.map((s) => (s.value === null ? null : [x.at(s.ts + windowMs / 2), y.at(s.value)])),
  )
  const limit = y.at(threshold)
  const visible = limit >= PAD.top - 1
  const over = series.filter((s) => s.value !== null && s.value > threshold).length
  const point = hover === null ? null : series[hover]
  return (
    <div
      ref={ref}
      className="relative overflow-x-clip"
      style={{ height }}
      onPointerMove={(e) => {
        const i = Math.floor(
          (x.invert(e.clientX - e.currentTarget.getBoundingClientRect().left) - from) / windowMs,
        )
        setHover(series[i] ? i : null)
      }}
      onPointerLeave={() => setHover(null)}
    >
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={`ค่าตลอด 24 ชั่วโมง สูงสุด ${format(peak)} เกินเกณฑ์ ${over} ช่วง`}
        className="absolute inset-0 text-[12px] tabular-nums"
      >
        <defs>
          <clipPath id={`${id}-over`}>
            <rect width={width} height={Math.max(0, limit)} />
          </clipPath>
        </defs>
        <line x1={PAD.left} x2={width - PAD.right} y1={y.at(0)} y2={y.at(0)} stroke="var(--axis)" />
        {timeTicks([from, to], width).map((t) => (
          <text key={t} x={x.at(t)} y={height - 5} textAnchor="middle" fill="var(--muted-foreground)">
            {time(t)}
          </text>
        ))}
        <g fill="none" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round">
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
          เกณฑ์ {format(threshold)}
          {!visible && ' (สูงกว่าค่าทั้งหมดมาก)'}
        </text>
        {point && point.value !== null && (
          <circle
            cx={x.at(point.ts + windowMs / 2)}
            cy={y.at(point.value)}
            r={4}
            fill={point.value > threshold ? 'var(--critical)' : 'var(--foreground)'}
            stroke="var(--card)"
            strokeWidth={2}
          />
        )}
      </svg>
      {point && (
        <Tip x={x.at(point.ts + windowMs / 2)} y={PAD.top} width={width}>
          <p className="text-muted-foreground">
            {dateTime(point.ts)}–{time(point.ts + windowMs)} น.
          </p>
          <p className="font-medium">{point.value === null ? 'ข้อมูลไม่พอ' : format(point.value)}</p>
        </Tip>
      )}
    </div>
  )
}
