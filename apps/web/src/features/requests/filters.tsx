import { RouteSelect } from '~/components/route-select'
import { SearchInput } from '~/components/search-input'
import { Segmented } from '~/components/segmented'
import type { RequestsSearch } from '~/lib/search'

type FiltersProps = { search: RequestsSearch; onChange: (patch: RequestsSearch) => void }

export function Filters({ search, onChange }: FiltersProps) {
  return (
    <div className="mt-8 mb-4 flex flex-wrap items-center gap-2">
      <SearchInput
        label="ค้นหาคำขอ"
        placeholder="path หรือ trace ID"
        className="w-full sm:w-64"
        value={search.q ?? ''}
        onChange={(q) => onChange({ q: q || undefined })}
      />
      <RouteSelect
        value={search.route ?? 'all'}
        onChange={(id) => onChange({ route: id === 'all' ? undefined : id })}
      />
      <Segmented
        label="สถานะ"
        value={search.status ?? 'all'}
        onChange={(status) => onChange({ status: status === 'all' ? undefined : status })}
        options={[
          { value: 'all', label: 'ทั้งหมด' },
          { value: 'ok', label: 'สำเร็จ' },
          { value: '4xx', label: '4xx' },
          { value: 'error', label: 'ล้มเหลว' },
        ]}
      />
      <Segmented
        label="เรียงตาม"
        className="md:ml-auto"
        value={search.sort ?? 'recent'}
        onChange={(sort) => onChange({ sort: sort === 'recent' ? undefined : sort })}
        options={[
          { value: 'recent', label: 'ล่าสุด' },
          { value: 'slow', label: 'ช้าสุด' },
        ]}
      />
    </div>
  )
}
