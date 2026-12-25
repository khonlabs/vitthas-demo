import type { Evidence } from '@vitthas/contracts'
import { Fragment } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '~/components/ui/popover'
import { EvidenceItem, METRIC_LABEL } from '~/features/issues/evidence-list'

/** A short name that says what the evidence is about without opening it */
function nameOf(item: Evidence) {
  switch (item.type) {
    case 'metric':
      return item.metric === 'layer_time' ? `${item.label} time` : METRIC_LABEL[item.metric]
    case 'deployment':
      return `deploy ${item.deploy.version}`
    case 'span':
      return 'slow step'
    case 'repeated_query':
      return 'repeated query'
    case 'exception':
      return item.exceptionType
    case 'dependency':
      return item.target
  }
}

/** The evidence this statement cites. Opens in place, so the reader keeps their position. */
export const Citations = ({ ids, evidence }: { ids: string[]; evidence: Evidence[] }) =>
  evidence
    .filter((item) => ids.includes(item.id))
    .map((item) => (
      <Fragment key={item.id}>
        {/* A space instead of a margin, so a label that wraps lines up with the text */}{' '}
        <Popover>
          <PopoverTrigger
            aria-label={`Evidence: ${nameOf(item)}`}
            className="inline-flex h-6 max-w-56 items-center rounded-md bg-accent px-2 align-middle text-[13px] font-normal text-foreground outline-none transition-shadow hover:ring-1 hover:ring-primary focus-visible:ring-2 focus-visible:ring-ring data-popup-open:ring-1 data-popup-open:ring-primary"
          >
            <span className="truncate">{nameOf(item)}</span>
          </PopoverTrigger>
          <PopoverContent>
            <EvidenceItem item={item} />
          </PopoverContent>
        </Popover>
      </Fragment>
    ))
