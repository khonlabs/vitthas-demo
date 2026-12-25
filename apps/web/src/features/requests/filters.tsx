import { RouteSelect } from '~/components/route-select'
import { SearchInput } from '~/components/search-input'
import { Segmented } from '~/components/segmented'
import { useProject, useScope } from '~/lib/scope'
import type { RequestsSearch } from '~/lib/search'

type FiltersProps = { search: RequestsSearch; onChange: (patch: RequestsSearch) => void }

export function Filters({ search, onChange }: FiltersProps) {
  const { routes } = useProject()
  const { service } = useScope()
  return (
    <div className="mt-8 mb-4 flex flex-wrap items-center gap-2">
      <SearchInput
        label="Search requests"
        placeholder="Path or trace ID"
        className="w-full sm:w-64"
        value={search.q ?? ''}
        onChange={(q) => onChange({ q: q || undefined })}
      />
      <RouteSelect
        routes={service === 'all' ? routes : routes.filter((r) => r.service === service)}
        className="rounded-full"
        value={search.route ?? null}
        onChange={(id) => onChange({ route: id ?? undefined })}
      />
      <Segmented
        label="Status"
        value={search.status ?? 'all'}
        onChange={(status) => onChange({ status: status === 'all' ? undefined : status })}
        options={[
          { value: 'all', label: 'All' },
          { value: 'ok', label: 'OK' },
          { value: '4xx', label: '4xx' },
          { value: 'error', label: 'Failed' },
        ]}
      />
      <Segmented
        label="Sort by"
        className="md:ml-auto"
        value={search.sort ?? 'recent'}
        onChange={(sort) => onChange({ sort: sort === 'recent' ? undefined : sort })}
        options={[
          { value: 'recent', label: 'Latest' },
          { value: 'slow', label: 'Slowest' },
        ]}
      />
    </div>
  )
}
