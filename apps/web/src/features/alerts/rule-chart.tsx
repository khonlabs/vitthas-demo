import type { AlertCondition, AlertPreview } from '@vitthas/contracts'
import { CountChart } from '~/components/charts/count-chart'
import { ThresholdChart } from '~/components/charts/threshold-chart'
import { MIN } from '~/lib/duration'
import { METRICS } from './metrics'

type RuleChartProps = { rule: AlertCondition; series: AlertPreview['series']; height?: number }

/** ค่า 24 ชั่วโมงเทียบกับเกณฑ์ ส่วนข้อผิดพลาดใหม่เป็นจำนวนนับจึงใช้แท่ง */
export function RuleChart({
  rule: { metric, threshold, windowMinutes },
  series,
  height = 116,
}: RuleChartProps) {
  const windowMs = windowMinutes * MIN
  if (metric === 'newError')
    return (
      <CountChart
        buckets={series.map(({ ts, value }) => ({ ts, count: value ?? 0 }))}
        bucketMs={windowMs}
        label="ข้อผิดพลาดใหม่ใน 24 ชั่วโมง"
        height={height}
      />
    )
  return (
    <ThresholdChart
      series={series}
      windowMs={windowMs}
      threshold={threshold}
      format={METRICS[metric].show}
      height={height}
    />
  )
}
