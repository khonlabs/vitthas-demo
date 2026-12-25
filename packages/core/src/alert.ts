import type { AlertCondition, AlertIncident, AlertMetric } from '@vitthas/contracts'
import { minutes, ms } from './format'

/** ค่าของกฎ ณ เวลาหนึ่ง คิดจากช่วงก่อนหน้าที่ยาวเท่า windowMinutes ค่า null คือข้อมูลน้อยเกินกว่าจะรู้ */
export type AlertPoint = { ts: number; value: number | null }

/** คำขอน้อยกว่านี้ p95 คือคำขอที่ช้าที่สุดตัวเดียว */
const MIN_REQUESTS = 20
/** ล้มเหลวหลายครั้งขนาดนี้เป็นเรื่องจริงแล้ว แม้ route นั้นจะมีคนเรียกไม่ถึง MIN_REQUESTS */
const MIN_FAILURES = 5

/** ค่าที่แกว่งอยู่แถวเกณฑ์ต้องปกติต่อเนื่องเท่านี้จึงถือว่าหาย ไม่อย่างนั้นทีมจะได้ข้อความถี่จนเลิกอ่าน */
export const RECOVER_AFTER_MS = 5 * 60_000

type WindowStats = { total: number; failures: number; p95: number }

export function alertValue(
  metric: Exclude<AlertMetric, 'newError'>,
  { total, failures, p95 }: WindowStats,
): number | null {
  if (metric === 'p95') return total >= MIN_REQUESTS ? p95 : null
  return total >= MIN_REQUESTS || failures >= MIN_FAILURES ? (failures / total) * 100 : null
}

type Limit = Pick<AlertCondition, 'metric' | 'threshold'>

/** ข้อผิดพลาดใหม่นับ "ตั้งแต่" เกณฑ์ ส่วนค่าอื่นต้อง "เกิน" เกณฑ์ */
export const isBreached = ({ metric, threshold }: Limit, value: number) =>
  metric === 'newError' ? value >= threshold : value > threshold

/**
 * ช่วงที่กฎต้องแจ้งเตือน หน้าลองกฎย้อนหลังและ worker ใช้ตัวนี้ร่วมกัน จำนวนครั้งที่ผู้ใช้เห็นก่อนสร้างกฎจึงตรงกับที่จะได้รับจริง
 * ช่วงที่ไม่รู้ค่าไม่ทำให้เหตุการณ์จบ เพราะยังบอกไม่ได้ว่าหายแล้ว
 *
 * @param points เรียงตามเวลา
 * @param open เหตุการณ์ที่เปิดค้างอยู่ก่อนถึงจุดแรก จะเป็นตัวแรกในผลลัพธ์
 */
export function incidentsOf(points: AlertPoint[], limit: Limit, open?: AlertIncident): AlertIncident[] {
  const incidents = open ? [{ ...open }] : []
  let calmSince: number | null = null
  for (const { ts, value } of points) {
    if (value === null) continue
    const last = incidents.at(-1)
    const active = last?.end === null ? last : null
    if (isBreached(limit, value)) {
      calmSince = null
      if (active) active.peak = Math.max(active.peak, value)
      else incidents.push({ start: ts, end: null, peak: value })
    } else if (active) {
      calmSince ??= ts
      if (ts - calmSince >= RECOVER_AFTER_MS) active.end = calmSince
    }
  }
  return incidents
}

export const ALERT_METRIC_LABELS: Record<AlertMetric, string> = {
  p95: 'p95',
  errorRate: 'อัตราล้มเหลว',
  newError: 'ข้อผิดพลาดใหม่',
}

export function formatAlertValue(metric: AlertMetric, value: number) {
  if (metric === 'p95') return ms(value)
  if (metric === 'newError') return `${value} ชนิด`
  return `${value.toFixed(value > 0 && value < 10 ? 1 : 0)}%`
}

/** เช่น "p95 เกิน 300 ms" */
export const describeLimit = ({ metric, threshold }: Limit) =>
  metric === 'newError'
    ? `พบข้อผิดพลาดใหม่ตั้งแต่ ${formatAlertValue(metric, threshold)}`
    : `${ALERT_METRIC_LABELS[metric]} เกิน ${formatAlertValue(metric, threshold)}`

/** เช่น "p95 เกิน 300 ms ใน 15 นาที" */
export const describeCondition = (condition: Limit & Pick<AlertCondition, 'windowMinutes'>) =>
  `${describeLimit(condition)} ใน ${minutes(condition.windowMinutes)}`
