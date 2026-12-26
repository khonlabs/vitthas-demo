import { linePath } from '~/lib/scale'

type SparkLineProps = { values: (number | null)[]; label: string; width?: number; height?: number }

/** A small trend line for tables. */
export function SparkLine({ values, label, width = 96, height = 28 }: SparkLineProps) {
  const max = Math.max(1, ...values.map((v) => v ?? 0))
  const points = values.map((v, i): [number, number] | null =>
    v === null ? null : [3 + (i * (width - 8)) / (values.length - 1), height - 4 - (v / max) * (height - 8)],
  )
  const last = points.findLast((p) => p !== null)
  return (
    <svg width={width} height={height} role="img" aria-label={label} className="overflow-visible">
      <path d={linePath(points)} fill="none" stroke="var(--dot)" strokeWidth={1.5} strokeLinejoin="bevel" />
      {last && <rect x={last[0] - 2.5} y={last[1] - 2.5} width={5} height={5} fill="var(--primary)" />}
    </svg>
  )
}

/** Count bars for tables. Empty slots still show as a thin line. */
export function SparkBars({ values, label }: { values: number[]; label: string }) {
  const max = Math.max(...values, 1)
  return (
    <div role="img" aria-label={label} className="flex h-7 w-32 items-end gap-0.5">
      {values.map((v, i) => (
        <span
          key={i}
          className="flex-1"
          style={{
            height: v ? `${Math.max(14, (v / max) * 100)}%` : 1,
            background: v ? 'var(--critical)' : 'var(--axis)',
          }}
        />
      ))}
    </div>
  )
}
