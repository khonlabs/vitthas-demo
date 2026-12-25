import type { Issue } from '@vitthas/contracts'
import { percent, signedMs } from '~/lib/format'

/** ต้นเหตุแบบสั้นจากหลักฐานชิ้นที่บอกได้ตรงที่สุด ใช้ในรายการ */
export function causeOf({ kind, evidence }: Issue) {
  for (const item of evidence)
    switch (item.type) {
      case 'exception':
        // ชื่อของข้อผิดพลาดมีชนิดอยู่แล้ว
        return kind === 'error' ? `เกิดที่ ${item.thrownIn}` : `${item.exceptionType} ที่ ${item.thrownIn}`
      case 'repeated_query':
        return item.statement
      case 'dependency':
        return `การรอใช้เวลา ${percent(item.share)} ของคำขอ`
      case 'metric':
        if (item.metric === 'layer_time') return `ชั้น ${item.label} ${signedMs(item.after - item.before)}`
    }
}
