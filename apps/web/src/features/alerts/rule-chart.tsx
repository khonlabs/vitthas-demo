import type { AlertCondition, AlertPreview } from '@vitthas/contracts'
import { formatAlertValue } from '@vitthas/core/alert'
import { CountChart } from '~/components/charts/count-chart'
import { ThresholdChart } from '~/components/charts/threshold-chart'
import { MIN } from '~/lib/duration'

type RuleChartProps = { rule: AlertCondition; series: AlertPreview['series']; height?: number }

/** ค่า 24 ชั่วโมงเทียบกับเกณฑ์ ส่วนข้อผิดพลาดใหม่เป็นจำนวนนับจึงใช้แท่ง */
export function RuleChart({
  rule: { metric, threshold, windowMinutes },
  series,
  height = 116,
}: RuleChartProps) {
  if (metric === 'newError')
    return (
      <CountChart
        buckets={series.map(({ ts, value }) => ({ ts, count: value ?? 0 }))}
        bucketMs={windowMinutes * MIN}
        label="ข้อผิดพลาดใหม่ใน 24 ชั่วโมง"
        height={height}
      />
    )
  return (
    <ThresholdChart
      series={series}
      threshold={threshold}
      format={(value) => formatAlertValue(metric, value)}
      height={height}
    />
  )
}
