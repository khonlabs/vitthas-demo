import { linePath } from './scale'

type SparkLineProps = { values: (number | null)[]; label: string; width?: number; height?: number }

/** เส้นแนวโน้มเล็กในตาราง */
export function SparkLine({ values, label, width = 96, height = 28 }: SparkLineProps) {
  const max = Math.max(1, ...values.map((v) => v ?? 0))
  const points = values.map((v, i): [number, number] | null =>
    v === null ? null : [3 + (i * (width - 8)) / (values.length - 1), height - 4 - (v / max) * (height - 8)],
  )
  const last = points.findLast((p) => p !== null)
  return (
    <svg width={width} height={height} role="img" aria-label={label} className="overflow-visible">
      <path d={linePath(points)} fill="none" stroke="var(--dot)" strokeWidth={1.5} strokeLinejoin="round" />
      {last && <circle cx={last[0]} cy={last[1]} r={2.75} fill="var(--primary)" />}
    </svg>
  )
}

/** แท่งจำนวนครั้งในตาราง ช่องที่ไม่มีเหตุการณ์ยังเห็นเป็นเส้นบาง */
export function SparkBars({ values, label }: { values: number[]; label: string }) {
  const max = Math.max(...values, 1)
  return (
    <div role="img" aria-label={label} className="flex h-7 w-32 items-end gap-0.5">
      {values.map((v, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: ตำแหน่งคือเวลา ไม่มีการสลับลำดับ
          key={i}
          className="flex-1 rounded-t-[1.5px]"
          style={{
            height: v ? `${Math.max(14, (v / max) * 100)}%` : 1,
            background: v ? 'var(--critical)' : 'var(--axis)',
          }}
        />
      ))}
    </div>
  )
}
