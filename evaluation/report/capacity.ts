import type { Step } from '../capacity/run'
import type { Measured } from '../lib/results'
import { mean } from '../lib/statistics'
import { achieved } from './chart'
import { number, percent, table } from './table'

export function capacityReport({ data: steps }: Measured<Step[]>) {
  const targets = [...new Set(steps.map(({ target }) => target))]
  const attempts = new Set(steps.map(({ attempt }) => attempt)).size
  const rows = targets.map((target) => {
    const ofTarget = steps.filter((step) => step.target === target)
    const average = (read: (step: Step) => number) => mean(ofTarget.map(read))
    const lags = ofTarget.map(({ lagMs }) => lagMs)
    return [
      number(target),
      `${ofTarget.filter(({ keptUp }) => keptUp).length} จาก ${attempts}`,
      number(average(({ spansPerSecond }) => spansPerSecond)),
      percent(average(({ ingestCpu }) => ingestCpu)),
      percent(average(({ clickhouseCpu }) => clickhouseCpu)),
      number(average(({ ingestMemoryMb }) => ingestMemoryMb)),
      number(average(({ responseP99Ms }) => responseP99Ms)),
      lags.includes(null) ? 'ไม่ครบในเวลา' : number(Math.max(...lags.map(Number)) / 1000, 1),
    ]
  })
  return {
    charts: {
      capacity: achieved({
        axes: { x: 'trace ต่อวินาทีที่ส่ง', y: 'trace ต่อวินาทีที่รับได้' },
        points: steps.map(({ target, tracesPerSecond }) => ({ x: target, y: tracesPerSecond })),
        equal: 'รับได้ครบ',
        color: '#257de0',
      }),
    },
    markdown: `## กำลังของตัวรับ

ใช้ Docker image ตัวเดียวกับที่ผู้ใช้ติดตั้งและค่าเริ่มต้นทุกอย่าง ตัวรับและ ClickHouse ได้ CPU คนละหนึ่งตัว เพิ่มโหลดทีละขั้น ขั้นละ 20 วินาที จนตัวรับปฏิเสธข้อมูลหรือเขียนตามไม่ทัน ทำซ้ำ ${attempts} ครั้งจากฐานข้อมูลเปล่า trace จำลองมีเฉลี่ยราว 15 span

${table(
  [
    'trace ต่อวินาทีที่ส่ง',
    'รับทัน (ครั้ง)',
    'span ต่อวินาที',
    'CPU ตัวรับ',
    'CPU ClickHouse',
    'หน่วยความจำตัวรับ (MB)',
    'p99 ของเวลาตอบ (ms)',
    'ตามทันช้าสุด (วินาที)',
  ],
  rows,
)}

![trace ที่รับได้เทียบกับที่ส่ง](capacity.png)`,
  }
}
