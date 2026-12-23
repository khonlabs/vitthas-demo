import { Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { RouteSelect } from '~/components/route-select'
import { Segmented } from '~/components/segmented'
import { InputGroup, InputGroupAddon, InputGroupInput } from '~/components/ui/input-group'
import type { RequestsSearch } from '~/schemas'

const TYPING_MS = 250

type FiltersProps = { search: RequestsSearch; onChange: (patch: RequestsSearch) => void }

export function Filters({ search, onChange }: FiltersProps) {
  return (
    <div className="mt-8 mb-4 flex flex-wrap items-center gap-2">
      <SearchBox value={search.q ?? ''} onChange={(q) => onChange({ q: q || undefined })} />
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

/** พิมพ์ได้ทันที แต่รอให้หยุดพิมพ์ก่อนจึงเปลี่ยน URL */
function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [draft, setDraft] = useState(value)
  const [synced, setSynced] = useState(value)
  // URL เปลี่ยนจากที่อื่น เช่น ล้างตัวกรองหรือกดย้อนกลับ
  if (value !== synced) {
    setSynced(value)
    setDraft(value)
  }
  useEffect(() => {
    if (draft === value) return
    const timer = setTimeout(() => onChange(draft), TYPING_MS)
    return () => clearTimeout(timer)
  }, [draft, value, onChange])
  return (
    <InputGroup className="h-9 w-full sm:w-64">
      <InputGroupAddon>
        <Search aria-hidden />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        aria-label="ค้นหาคำขอ"
        placeholder="path หรือ trace ID"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
    </InputGroup>
  )
}
