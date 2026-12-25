import type { AlertCondition, AlertMetric } from '@vitthas/contracts'
import { minutes, ms } from '~/lib/format'

type Metric = {
  label: string
  /** ชื่อช่องกรอกเกณฑ์ */
  input: string
  unit: string
  suggested: number
  show: (value: number) => string
}

export const METRICS: Record<AlertMetric, Metric> = {
  p95: { label: 'p95', input: 'ช้าเกิน', unit: 'ms', suggested: 300, show: ms },
  errorRate: {
    label: 'อัตราล้มเหลว',
    input: 'ล้มเหลวเกิน',
    unit: '%',
    suggested: 5,
    show: (v) => `${v.toFixed(v < 10 ? 1 : 0)}%`,
  },
  newError: {
    label: 'ข้อผิดพลาดใหม่',
    input: 'พบอย่างน้อย',
    unit: 'ชนิด',
    suggested: 1,
    show: (v) => `${v} ชนิด`,
  },
}

export function describeCondition({ metric, threshold, windowMinutes }: AlertCondition) {
  const { label, show } = METRICS[metric]
  const what =
    metric === 'newError' ? `พบข้อผิดพลาดใหม่ตั้งแต่ ${show(threshold)}` : `${label} เกิน ${show(threshold)}`
  return `${what} ใน ${minutes(windowMinutes)}`
}
