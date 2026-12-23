import { useSuspenseQuery } from '@tanstack/react-query'
import { BellRing, Plus } from 'lucide-react'
import { AnimatePresence, m } from 'motion/react'
import { useState } from 'react'
import { PageHeader } from '~/components/page'
import { EmptyState } from '~/components/states'
import { Button } from '~/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '~/components/ui/sheet'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import { CreateAlertForm } from './create-alert'
import { RuleCard } from './rule-card'

export function AlertsPage() {
  const { project } = useScope()
  const { data } = useSuspenseQuery(queries.alerts(project))
  const [creating, setCreating] = useState(false)
  const firing = data.filter((r) => r.firing).length
  const createButton = (
    <Button size="lg" className="px-3.5" onClick={() => setCreating(true)}>
      <Plus aria-hidden /> สร้างกฎ
    </Button>
  )
  return (
    <>
      <PageHeader
        title={firing ? `กำลังแจ้งเตือนอยู่ ${firing} กฎ` : 'ไม่มีกฎที่กำลังแจ้งเตือน'}
        note="ส่งผ่าน webhook หรืออีเมลเมื่อค่าเกินเกณฑ์"
        actions={createButton}
      />
      {data.length === 0 ? (
        <EmptyState icon={BellRing} title="ยังไม่มีกฎการแจ้งเตือน">
          สร้างกฎแรกเพื่อให้รู้ก่อนผู้ใช้เมื่อระบบช้าหรือล้มเหลว
        </EmptyState>
      ) : (
        <ul className="grid gap-4">
          <AnimatePresence initial={false} mode="popLayout">
            {data.map((rule) => (
              <m.li
                key={rule.id}
                layout="position"
                initial={{ opacity: 0, y: -12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.3, ease: [0.25, 1, 0.5, 1] }}
              >
                <RuleCard rule={rule} />
              </m.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
      <Sheet open={creating} onOpenChange={setCreating}>
        <SheetContent className="w-full! gap-0 sm:max-w-md!">
          <SheetHeader className="p-5">
            <SheetTitle className="text-lg font-semibold">สร้างกฎใหม่</SheetTitle>
            <SheetDescription>ปรับเกณฑ์แล้วดูได้ทันทีว่าจะเตือนบ่อยแค่ไหน</SheetDescription>
          </SheetHeader>
          <CreateAlertForm onDone={() => setCreating(false)} />
        </SheetContent>
      </Sheet>
    </>
  )
}
