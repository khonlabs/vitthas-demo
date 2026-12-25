import { DeliveryError } from '@vitthas/alerts'
import type { AlertNotice } from '@vitthas/contracts'
import type { Context } from './context'
import { NotDeliveredError } from './errors'

/** หน้าตาเหมือนข้อความจริง ผู้ใช้จึงรู้ก่อนเกิดเหตุว่าทีมจะเห็นอะไร */
export const sampleNotice = ({ slug, name }: { slug: string; name: string }): AlertNotice => ({
  event: 'firing',
  test: true,
  project: { slug, name },
  rule: {
    name: 'ตัวอย่างการแจ้งเตือน',
    metric: 'p95',
    routeId: null,
    route: null,
    threshold: 300,
    windowMinutes: 15,
  },
  incident: { start: Date.now(), end: null, peak: 512 },
  deploys: [],
  errors: [],
})

/** รอผลการส่งทดสอบ ถ้าไม่สำเร็จให้ผู้ใช้เห็นสาเหตุเดียวกับที่ worker จะเจอ */
export async function confirmDelivery({ log }: Pick<Context, 'log'>, sending: Promise<void>) {
  try {
    await sending
  } catch (error) {
    if (!(error instanceof DeliveryError)) throw error
    log.warn('ส่งข้อความทดสอบไม่สำเร็จ', { error })
    throw new NotDeliveredError(error.message)
  }
}
