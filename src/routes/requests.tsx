import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { TraceTable } from '~/components/trace-table'
import { Button, Card, Empty, Loading, PageHead, ScopeBar, Segmented } from '~/components/common'
import { int } from '~/lib/format'
import { queries } from '~/lib/queries'
import { ROUTES } from '~/mocks/fixtures'
import { RequestsSearchSchema, type RequestsSearch } from '~/schemas'
import { currentScope, useScope } from '~/stores/ui'

export const Route = createFileRoute('/requests')({
  validateSearch: RequestsSearchSchema,
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(queries.requests(currentScope(), deps)),
  head: () => ({ meta: [{ title: 'คำขอ | Vitthas' }] }),
  component: Requests,
})

function Requests() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { data, isPlaceholderData } = useQuery(queries.requests(useScope(), search))
  // เปลี่ยนตัวกรองแล้วกลับไปหน้าแรกเสมอ
  const set = (patch: Partial<RequestsSearch>) => navigate({ search: (s) => ({ ...s, page: undefined, ...patch }), replace: true })
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1
  return (
    <>
      <PageHead title="คำขอ" note="กดที่แถวเพื่อดูว่าคำขอนั้นใช้เวลาไปกับอะไร"><ScopeBar /></PageHead>
      <Card>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <input type="search" className="w-60" aria-label="ค้นหาคำขอ" placeholder="path หรือ trace ID" value={search.q ?? ''} onChange={(e) => set({ q: e.target.value || undefined })} />
          <select aria-label="Route" value={search.route ?? ''} onChange={(e) => set({ route: e.target.value || undefined })}>
            <option value="">ทุก route</option>
            {ROUTES.map((r) => <option key={r.id} value={r.id}>{r.method} {r.path}</option>)}
          </select>
          <Segmented label="สถานะ" value={search.status ?? 'all'} onChange={(v) => set({ status: v === 'all' ? undefined : v })}
            options={[{ value: 'all', label: 'ทั้งหมด' }, { value: 'ok', label: 'สำเร็จ' }, { value: '4xx', label: '4xx' }, { value: 'error', label: 'ล้มเหลว' }]} />
          <Segmented label="เรียงตาม" value={search.sort ?? 'recent'} onChange={(v) => set({ sort: v === 'recent' ? undefined : v })}
            options={[{ value: 'recent', label: 'ล่าสุด' }, { value: 'slow', label: 'ช้าที่สุด' }]} />
        </div>
        {!data ? <Loading rows={12} /> : data.total === 0 ? (
          <Empty title="ไม่มีคำขอที่ตรงกับตัวกรอง">
            <Button className="mt-2" onClick={() => navigate({ search: {} })}>ล้างตัวกรอง</Button>
          </Empty>
        ) : (
          <>
            <TraceTable items={data.items} stale={isPlaceholderData} />
            <div className="border-border flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
              <p className="text-muted-foreground tabular-nums">{int(data.total)} คำขอ หน้า {data.page} จาก {int(pages)}</p>
              <div className="flex gap-2">
                <Button disabled={data.page <= 1} onClick={() => set({ page: data.page - 1 })}>ก่อนหน้า</Button>
                <Button disabled={data.page >= pages} onClick={() => set({ page: data.page + 1 })}>ถัดไป</Button>
              </div>
            </div>
          </>
        )}
      </Card>
    </>
  )
}
