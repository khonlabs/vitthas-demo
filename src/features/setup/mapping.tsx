import { cn } from 'cn'
import { useState } from 'react'
import { LayerTag } from '~/components/layers'
import { Section } from '~/components/page'
import { Segmented } from '~/components/segmented'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '~/components/ui/table'
import { ALL_FRAMEWORKS, FRAMEWORKS } from '~/lib/frameworks'
import { useProject } from '~/lib/scope'
import { nativeNames, STAGES } from './stages'

/** ตารางเทียบชื่อของทุกเฟรมเวิร์กกับชั้นกลาง */
export function Mapping() {
  const { services } = useProject()
  const used = new Set(services.map((s) => s.framework))
  const [shown, setShown] = useState<'used' | 'all'>('used')
  const rows = shown === 'all' ? ALL_FRAMEWORKS : ALL_FRAMEWORKS.filter((f) => used.has(f))
  return (
    <Section
      title="ชื่อต่างกัน ชั้นเดียวกัน"
      note="adapter แปลงชื่อของแต่ละเฟรมเวิร์กเป็น fw.layer ชุดเดียวก่อนส่ง หน้าจอทุกหน้าจึงใช้ได้กับทุกเฟรมเวิร์ก"
    >
      <Segmented
        label="เฟรมเวิร์กที่แสดง"
        value={shown}
        options={[
          { value: 'used', label: 'ที่โปรเจกต์นี้ใช้' },
          { value: 'all', label: `ทั้งหมด ${ALL_FRAMEWORKS.length}` },
        ]}
        onChange={setShown}
        className="mb-4 w-fit"
      />
      <div className="overflow-hidden rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="sticky left-0 z-10 bg-background pl-4">เฟรมเวิร์ก</TableHead>
              {STAGES.map(({ layer }) => (
                <TableHead key={layer}>
                  <LayerTag layer={layer} />
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((f) => (
              <TableRow key={f} className="hover:bg-transparent">
                <TableCell className="sticky left-0 z-10 bg-background py-3 pl-4">
                  <span className="font-medium">{FRAMEWORKS[f].label}</span>
                  <span
                    className={cn(
                      'block text-[13px]',
                      used.has(f) ? 'text-primary' : 'text-muted-foreground',
                    )}
                  >
                    {used.has(f) ? 'ใช้ในโปรเจกต์นี้' : FRAMEWORKS[f].language}
                  </span>
                </TableCell>
                {STAGES.map(({ layer, from }) => (
                  <TableCell key={layer} className="text-[13px]">
                    {nativeNames(f, from)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Section>
  )
}
