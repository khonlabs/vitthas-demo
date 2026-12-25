import { useSuspenseQuery } from '@tanstack/react-query'
import { BellRing, Plus } from 'lucide-react'
import { AnimatePresence, m } from 'motion/react'
import { PageHeader } from '~/components/page'
import { EmptyState } from '~/components/states'
import { Button } from '~/components/ui/button'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import { RuleCard } from './rule-card'
import { RuleSheet } from './rule-sheet'

export function AlertsPage() {
  const { project } = useScope()
  const { data } = useSuspenseQuery(queries.alerts(project))
  const firing = data.filter((r) => r.firing).length
  const createButton = (
    <RuleSheet
      trigger={
        <Button size="lg" className="px-3.5">
          <Plus aria-hidden /> สร้างกฎ
        </Button>
      }
    />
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
    </>
  )
}
