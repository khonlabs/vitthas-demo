import type { Layer } from '@vitthas/contracts'
import { ADAPTERS, FRAMEWORKS, type KnownFramework, NATIVE, type Stage } from '@vitthas/semantics'
import { useState } from 'react'
import { LayerTag } from '~/components/layers'
import { Panel, Section } from '~/components/page'
import { Segmented } from '~/components/segmented'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '~/components/ui/table'
import { useProject } from '~/lib/scope'

const ALL = Object.keys(FRAMEWORKS) as KnownFramework[]

/** ชั้นที่ชื่อเรียกต่างกันตามเฟรมเวิร์ก */
const COLUMNS: { layer: Layer; stages: Stage[] }[] = [
  { layer: 'middleware', stages: ['middleware', 'interceptor'] },
  { layer: 'guard', stages: ['guard'] },
  { layer: 'pipe', stages: ['pipe'] },
  { layer: 'handler', stages: ['handler'] },
  { layer: 'provider', stages: ['provider'] },
  { layer: 'db', stages: ['db'] },
]

const nativeNames = (framework: KnownFramework, stages: Stage[]) =>
  [...new Set(stages.map((stage) => NATIVE[framework][stage]))].join(', ')

function originOf(framework: KnownFramework, used: Set<string>) {
  if (used.has(framework)) return 'ใช้ในโปรเจกต์นี้'
  return (ADAPTERS as readonly string[]).includes(framework) ? 'มี SDK' : FRAMEWORKS[framework].language
}

/** ตารางเทียบชื่อที่แต่ละเฟรมเวิร์กใช้กับชั้นกลาง */
export function Mapping() {
  const { services } = useProject()
  const [shown, setShown] = useState<'relevant' | 'all'>('relevant')
  const used = new Set(services.map((service) => service.framework))
  const relevant = ALL.filter((id) => used.has(id) || (ADAPTERS as readonly string[]).includes(id))
  return (
    <Section
      title="ชื่อต่างกัน ชั้นเดียวกัน"
      note="แต่ละเฟรมเวิร์กเรียกขั้นตอนของตัวเองไม่เหมือนกัน Vitthas แปลงเป็นชั้นชุดเดียว บริการที่ใช้คนละเฟรมเวิร์กจึงเทียบกันได้"
      actions={
        <Segmented
          label="เฟรมเวิร์กที่แสดง"
          value={shown}
          options={[
            { value: 'relevant', label: 'ที่เกี่ยวกับคุณ' },
            { value: 'all', label: `ทั้งหมด ${ALL.length}` },
          ]}
          onChange={setShown}
        />
      }
    >
      <Panel>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="sticky left-0 z-10 bg-card pl-4">เฟรมเวิร์ก</TableHead>
              {COLUMNS.map(({ layer }) => (
                <TableHead key={layer}>
                  <LayerTag layer={layer} />
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {(shown === 'all' ? ALL : relevant).map((id) => (
              <TableRow key={id} className="hover:bg-transparent">
                <TableCell className="sticky left-0 z-10 bg-card py-3 pl-4">
                  <span className="font-medium">{FRAMEWORKS[id].label}</span>
                  <span className="block text-[13px] text-muted-foreground">{originOf(id, used)}</span>
                </TableCell>
                {COLUMNS.map(({ layer, stages }) => (
                  <TableCell key={layer} className="text-[13px]">
                    {nativeNames(id, stages)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Panel>
    </Section>
  )
}
