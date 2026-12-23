import { Link } from '@tanstack/react-router'
import type { TraceSummary } from '~/schemas'
import { dateTime, ms, timeSec } from '~/lib/format'
import { LayerStrip } from './layers'
import { RouteName, ROW, ServiceTag, StatusBadge, TableWrap } from './common'

export function TraceTable({ items, showRoute = true, withDate, stale }: { items: TraceSummary[]; showRoute?: boolean; withDate?: boolean; stale?: boolean }) {
  const max = Math.max(...items.map((t) => t.duration))
  return (
    <TableWrap stale={stale}>
      <thead>
        <tr><th>เวลา</th>{showRoute && <><th>คำขอ</th><th>บริการ</th></>}<th>สถานะ</th><th className="text-right">ใช้เวลา</th><th className="w-[30%]">แยกตามชั้น</th><th>Trace</th></tr>
      </thead>
      <tbody>
        {items.map((t) => (
          <tr key={t.id} className={ROW}>
            <td className="whitespace-nowrap tabular-nums">{withDate ? dateTime(t.ts) : timeSec(t.ts)}</td>
            {showRoute && <><td className="whitespace-nowrap"><RouteName method={t.method} path={t.path} /></td><td><ServiceTag service={t.service} /></td></>}
            <td><StatusBadge status={t.status} /></td>
            <td className="text-right font-medium whitespace-nowrap tabular-nums">{ms(t.duration)}</td>
            <td className="min-w-40"><LayerStrip layers={t.layers} max={max} /></td>
            <td><Link to="/traces/$traceId" params={{ traceId: t.id }} className="row-link text-muted-foreground font-mono text-xs">{t.id.slice(0, 8)}</Link></td>
          </tr>
        ))}
      </tbody>
    </TableWrap>
  )
}
