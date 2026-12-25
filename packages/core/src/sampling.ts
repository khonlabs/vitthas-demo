import type { SampleReason, SamplingPolicy } from '@vitthas/contracts'
import type { AssembledTrace } from './assemble'

/** reason บอกว่าทำไมจึงเก็บ null คือเก็บไว้แค่สรุปของคำขอ */
export type SamplingDecision = { keep: true; reason: SampleReason } | { keep: false; reason: null }

const keep = (reason: SampleReason): SamplingDecision => ({ keep: true, reason })

/**
 * ตำแหน่งของ trace ระหว่าง 0 ถึง 100 trace เดิมได้ตำแหน่งเดิมเสมอ มาซ้ำหรือเริ่มระบบใหม่ก็ได้ผลเดิม
 *
 * ใช้ hash แทนตัวเลขใน trace id ตรง ๆ เพราะ SDK บางภาษาสุ่มจากตัวเลขชุดนั้นไปก่อนแล้ว
 * การดูผลล่วงหน้าใน ClickHouse คำนวณค่าเดียวกันด้วย `xxHash64(trace_id) % 10000 / 100`
 */
export const samplingPosition = (traceId: string) => Number(Bun.hash.xxHash64(traceId) % 10_000n) / 100

/** trace ที่ยังไม่มีคำขอ เช่นมาแค่บางส่วน ดูจาก span ที่มีแทน */
const failedIn = ({ requests, spans }: AssembledTrace) =>
  requests.length > 0 ? requests.some((request) => request.failed) : spans.some((span) => span.failed)

/**
 * ตัดสินจากผลของ trace ทั้งตัวตามนโยบายของโปรเจกต์
 *
 * earlier คือผลของส่วนก่อนหน้าเมื่อ trace มาถึงเป็นหลายช่วง ส่วนที่ตามมาถูกเก็บตามกัน
 * แต่ถ้าส่วนก่อนหน้าไม่ถูกเก็บแล้วส่วนนี้ล้มเหลวหรือช้า ยังเก็บเท่าที่เหลือ
 */
export function decideSampling(
  trace: AssembledTrace,
  policy: SamplingPolicy,
  earlier?: SamplingDecision,
): SamplingDecision {
  if (policy.keepErrors && failedIn(trace)) return keep('error')
  // คำขอที่ค้างอยู่ยังไม่รู้เวลาที่ใช้ รู้แค่ว่านานกว่าที่ตัวรับยอมรอ
  if (trace.unfinished || trace.requests.some((request) => request.entry.durationMs > policy.slowMs))
    return keep('slow')
  if (earlier?.keep) return earlier
  return samplingPosition(trace.traceId) < policy.baselinePercent
    ? keep('baseline')
    : { keep: false, reason: null }
}
