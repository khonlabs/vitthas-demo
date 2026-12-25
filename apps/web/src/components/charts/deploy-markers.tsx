import { Link } from '@tanstack/react-router'
import type { Deploy } from '@vitthas/contracts'
import { cn } from 'cn'
import { time } from '~/lib/format'

type DeployMarkersProps = {
  deploys: Deploy[]
  x: (ts: number) => number
  width: number
  height: number
}

/** เส้นเวลา deploy พร้อมป้ายที่กดไปดูผลก่อนและหลังได้ วางทับกราฟที่ใช้แกนเวลาเดียวกัน */
export function DeployMarkers({ deploys, x, width, height }: DeployMarkersProps) {
  // deploy ที่อยู่ใกล้กันจนป้ายจะชนกัน รวมเป็นป้ายเดียว
  const marks: { left: number; items: Deploy[] }[] = []
  for (const d of deploys) {
    const left = x(d.ts)
    if (left < 0 || left > width) continue
    const last = marks.at(-1)
    if (last && left - last.left < 120) last.items.push(d)
    else marks.push({ left, items: [d] })
  }
  return marks.map(({ left, items: [first, ...rest] }) => {
    const flip = left > width - 150
    return (
      <div key={first.id} className="pointer-events-none absolute top-0" style={{ left, height }}>
        <span className="absolute inset-y-0 w-px bg-foreground/70" />
        <Link
          to="/deploys/$deployId"
          params={{ deployId: first.id }}
          title={[first, ...rest].map((d) => `${d.service} ${d.version} เวลา ${time(d.ts)} น.`).join('\n')}
          className={cn(
            'pointer-events-auto absolute top-0 z-10 flex h-6 items-center bg-foreground px-2 text-xs font-medium whitespace-nowrap text-background transition-opacity hover:opacity-85',
            flip ? 'right-0 rounded-l-md' : 'left-0 rounded-r-md',
          )}
        >
          deploy {first.version}
          {rest.length > 0 && ` +${rest.length}`}
        </Link>
      </div>
    )
  })
}
