import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import type { Bucket, RequestFilter } from '@vitthas/contracts'
import { ChartScatter, Table2 } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { Button } from '~/components/ui/button'
import { Skeleton } from '~/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '~/components/ui/table'
import { int, ms, time } from '~/lib/format'
import { queries } from '~/lib/queries'
import { scopeSearch } from '~/lib/scope'
import type { Scope } from '~/lib/search'
import { type Region, RequestCloud } from './request-cloud'

type RequestChartProps = {
  scope: Scope
  title: ReactNode
  filter?: RequestFilter
  focusRoute?: string
  region?: Region
  /** ค่าเริ่มต้นคือไปที่หน้าคำขอพร้อมพื้นที่ที่เลือก */
  onSelectRegion?: (region: Region) => void
  height?: number
}

/** กราฟคำขอพร้อมหัวเรื่องและมุมมองตาราง */
export function RequestChart({
  scope,
  filter,
  title,
  height = 330,
  onSelectRegion,
  ...cloud
}: RequestChartProps) {
  const [asTable, setAsTable] = useState(false)
  const navigate = useNavigate()
  const timeline = useQuery(queries.timeline(scope, filter))
  // จุดมีหลายพันรายการ จึงไม่อยู่ใน loader เพื่อไม่ให้ถูกฝังไว้ใน HTML
  const points = useQuery(queries.points(scope, filter))
  const openRegion = (region: Region) =>
    navigate({ to: '/requests', search: { ...region, ...filter, service: scopeSearch(scope).service } })
  const selectRegion = onSelectRegion ?? openRegion
  return (
    <section className="min-w-0">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div>
          <h2 className="text-[17px] leading-snug font-semibold">{title}</h2>
          <p className="text-[13px] text-muted-foreground">
            หนึ่งจุดคือหนึ่งคำขอ
            <Key color="var(--critical)">ล้มเหลว</Key>
            <span className="ml-3 max-sm:hidden pointer-coarse:hidden">
              กดจุดเพื่อเปิด trace หรือลากเพื่อเลือกคำขอในพื้นที่นั้น
            </span>
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          onClick={() => setAsTable(!asTable)}
        >
          {asTable ? <ChartScatter aria-hidden /> : <Table2 aria-hidden />}
          {asTable ? 'ดูกราฟ' : 'ดูตาราง'}
        </Button>
      </div>
      {!timeline.data ? (
        <Skeleton className="w-full rounded-xl" style={{ height }} />
      ) : asTable ? (
        <BucketTable
          buckets={timeline.data.buckets}
          bucketMs={timeline.data.bucketMs}
          height={height}
          onSelect={selectRegion}
        />
      ) : (
        <RequestCloud
          {...timeline.data}
          {...cloud}
          points={points.data}
          height={height}
          onSelectRegion={selectRegion}
        />
      )}
    </section>
  )
}

const Key = ({ color, children }: { color: string; children: ReactNode }) => (
  <span className="ml-3 inline-flex items-center gap-1.5">
    <span aria-hidden className="size-2 rounded-full" style={{ background: color }} />
    {children}
  </span>
)

type BucketTableProps = {
  buckets: Bucket[]
  bucketMs: number
  height: number
  onSelect: (region: Region) => void
}

/** ข้อมูลเดียวกับกราฟ เลือกช่วงเวลาได้โดยไม่ต้องลาก */
function BucketTable({ buckets, bucketMs, height, onSelect }: BucketTableProps) {
  const value = (v: number | null) => (v === null ? 'ไม่มีข้อมูล' : ms(v))
  return (
    <div className="overflow-auto rounded-xl border" style={{ height }}>
      <Table className="tabular-nums">
        <TableHeader className="sticky top-0 bg-card">
          <TableRow>
            <TableHead>เวลา</TableHead>
            <TableHead className="text-right">คำขอ</TableHead>
            <TableHead className="text-right">ล้มเหลว</TableHead>
            <TableHead className="text-right">p50</TableHead>
            <TableHead className="text-right">p95</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {buckets.toReversed().map((b) => (
            <TableRow key={b.ts}>
              <TableCell>
                <Button
                  variant="link"
                  className="h-auto p-0"
                  onClick={() => onSelect({ from: b.ts, to: b.ts + bucketMs })}
                >
                  {time(b.ts)}–{time(b.ts + bucketMs)}
                </Button>
              </TableCell>
              <TableCell className="text-right">{int(b.count)}</TableCell>
              <TableCell className="text-right">{int(b.errors)}</TableCell>
              <TableCell className="text-right">{value(b.p50)}</TableCell>
              <TableCell className="text-right">{value(b.p95)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
