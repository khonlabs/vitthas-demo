import type { Layer } from '@vitthas/contracts'
import { ADAPTERS, FRAMEWORKS, type KnownFramework, NATIVE, type Stage } from '@vitthas/semantics'
import { useState } from 'react'
import { createAppColumnHelper, DataTable, useAppTable } from '~/components/data-table'
import { LayerTag } from '~/components/layers'
import { Panel, Section } from '~/components/page'
import { Segmented } from '~/components/segmented'
import { useProject } from '~/lib/scope'

const ALL = Object.keys(FRAMEWORKS) as KnownFramework[]

/** Layers that go by different names in different frameworks. */
const MAPPED: { layer: Layer; stages: Stage[] }[] = [
  { layer: 'middleware', stages: ['middleware', 'interceptor'] },
  { layer: 'guard', stages: ['guard'] },
  { layer: 'pipe', stages: ['pipe'] },
  { layer: 'handler', stages: ['handler'] },
  { layer: 'provider', stages: ['provider'] },
  { layer: 'db', stages: ['db'] },
]

type Framework = { id: KnownFramework; origin: string }

const column = createAppColumnHelper<Framework>()
const COLUMNS = column.columns([
  column.display({
    id: 'framework',
    header: 'Framework',
    // Stays in view while the layers scroll past it on small screens
    meta: { className: 'sticky left-0 bg-card' },
    cell: ({ row: { original: framework } }) => (
      <div className="py-1">
        <span className="font-medium">{FRAMEWORKS[framework.id].label}</span>
        <span className="block text-[13px] text-muted-foreground">{framework.origin}</span>
      </div>
    ),
  }),
  ...MAPPED.map(({ layer, stages }) =>
    column.display({
      id: layer,
      header: () => <LayerTag layer={layer} />,
      cell: ({ row: { original: framework } }) => (
        <span className="text-[13px]">{nativeNames(framework.id, stages)}</span>
      ),
    }),
  ),
])

const nativeNames = (framework: KnownFramework, stages: Stage[]) =>
  [...new Set(stages.map((stage) => NATIVE[framework][stage]))].join(', ')

function originOf(framework: KnownFramework, used: Set<string>) {
  if (used.has(framework)) return 'Used in this project'
  return (ADAPTERS as readonly string[]).includes(framework)
    ? 'SDK available'
    : FRAMEWORKS[framework].language
}

/** What each framework calls the shared layers. */
export function Mapping() {
  const { services } = useProject()
  const [shown, setShown] = useState<'relevant' | 'all'>('relevant')
  const used = new Set(services.map((service) => service.framework))
  const frameworks = ALL.filter(
    (id) => shown === 'all' || used.has(id) || (ADAPTERS as readonly string[]).includes(id),
  ).map((id) => ({ id, origin: originOf(id, used) }))
  const table = useAppTable({ columns: COLUMNS, data: frameworks, getRowId: ({ id }) => id })
  return (
    <Section
      title="Different names, same layers"
      note="Every framework names its steps differently. Vitthas maps them to one set of layers, so services on different frameworks can be compared."
      actions={
        <Segmented
          label="Frameworks shown"
          value={shown}
          options={[
            { value: 'relevant', label: 'Relevant to you' },
            { value: 'all', label: `All ${ALL.length}` },
          ]}
          onChange={setShown}
        />
      }
    >
      <Panel>
        <DataTable table={table} label="Framework names" />
      </Panel>
    </Section>
  )
}
