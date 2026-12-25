import { useSuspenseQuery } from '@tanstack/react-query'
import { BellRing, Plus } from 'lucide-react'
import { AnimatePresence, m } from 'motion/react'
import { PageHeader } from '~/components/page'
import { EmptyState } from '~/components/states'
import { Button } from '~/components/ui/button'
import { count } from '~/lib/format'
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
          <Plus aria-hidden /> Create rule
        </Button>
      }
    />
  )
  return (
    <>
      <PageHeader
        title={firing ? `${count(firing, 'alert')} firing` : 'No alerts firing'}
        note="Sends a webhook or an email when a value goes above its limit."
        actions={createButton}
      />
      {data.length === 0 ? (
        <EmptyState icon={BellRing} title="No alert rules yet">
          Create a rule to hear about slow or failing requests before your users do.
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
