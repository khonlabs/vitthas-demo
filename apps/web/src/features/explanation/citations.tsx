import type { Evidence } from '@vitthas/contracts'
import { Fragment } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '~/components/ui/popover'
import { EvidenceItem, METRIC_LABEL } from '~/features/issues/evidence-list'

/** ชื่อสั้นที่บอกได้ว่าหลักฐานพูดถึงอะไรโดยไม่ต้องเปิด */
function nameOf(item: Evidence) {
  switch (item.type) {
    case 'metric':
      return item.metric === 'layer_time' ? `เวลาในชั้น ${item.label}` : METRIC_LABEL[item.metric]
    case 'deployment':
      return `deploy ${item.deploy.version}`
    case 'span':
      return 'ขั้นตอนที่ช้า'
    case 'repeated_query':
      return 'query ซ้ำ'
    case 'exception':
      return item.exceptionType
    case 'dependency':
      return item.target
  }
}

/** หลักฐานที่ข้อความนี้อ้าง เปิดดูได้ตรงนั้นโดยไม่เสียตำแหน่งที่อ่านอยู่ */
export const Citations = ({ ids, evidence }: { ids: string[]; evidence: Evidence[] }) =>
  evidence
    .filter((item) => ids.includes(item.id))
    .map((item) => (
      <Fragment key={item.id}>
        {/* เว้นด้วยช่องว่างแทน margin ป้ายที่ขึ้นบรรทัดใหม่จึงชิดขอบเดียวกับข้อความ */}{' '}
        <Popover>
          <PopoverTrigger
            aria-label={`หลักฐาน ${nameOf(item)}`}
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
