import { cn } from 'cn'
import { LayerTag } from '~/components/layers'
import { Section } from '~/components/page'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '~/components/ui/table'
import { FRAMEWORKS } from '~/lib/frameworks'
import { useProject } from '~/lib/scope'
import type { Framework } from '~/schemas'
import { nativeNames, STAGES } from './stages'

/** ตารางเทียบชื่อของทุกเฟรมเวิร์กกับชั้นกลาง */
export function Mapping() {
  const { services } = useProject()
  const used = new Set(services.map((s) => s.framework))
  return (
    <Section
      title="ชื่อต่างกัน ชั้นเดียวกัน"
      note="adapter แปลงชื่อของแต่ละเฟรมเวิร์กเป็น fw.layer ชุดเดียวก่อนส่ง หน้าจอทุกหน้าจึงใช้ได้กับทุกเฟรมเวิร์ก"
    >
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
            {(Object.keys(FRAMEWORKS) as Framework[]).map((f) => (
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
