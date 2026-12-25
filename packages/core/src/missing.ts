import { isEntrySpan } from './assemble'
import type { Span } from './span'

/**
 * สิ่งที่ trace นี้น่าจะยังขาด
 *
 * - `parent` ขั้นตอนที่ครอบอยู่ในบริการเดียวกัน SDK ส่ง span ตอนจบ ลูกจึงมาถึงก่อนแม่เสมอ แปลว่าคำขอยังทำงานอยู่
 * - `service` อีกฝั่งของการเรียกข้ามบริการ แต่ละบริการส่งข้อมูลคนละรอบ หรือฝั่งนั้นอาจไม่ได้ต่อกับระบบนี้เลย
 */
export type Missing = 'nothing' | 'service' | 'parent'

export function missingFrom(spans: Span[]): Missing {
  const received = new Set(spans.map((span) => span.spanId))
  const parents = new Set(spans.map((span) => span.parentSpanId))
  let missing: Missing = 'nothing'
  for (const span of spans) {
    const orphan = span.parentSpanId !== null && !received.has(span.parentSpanId)
    if (orphan && !isEntrySpan(span, null)) return 'parent'
    if (orphan || (span.layer === 'external' && !parents.has(span.spanId))) missing = 'service'
  }
  return missing
}
