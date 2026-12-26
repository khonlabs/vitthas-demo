import type { Measured } from '../lib/results'
import { mean } from '../lib/statistics'
import {
  type App,
  APPS,
  type OverheadResults,
  type Route,
  ROUTES,
  type Sample,
  type Variant,
  VARIANTS,
} from '../overhead/cases'
import { compareWithNone, READ } from '../overhead/summary'
import { groupedBars, type Series } from './chart'
import { interval, number, percent, table } from './table'

const APP_NAMES: Record<App, string> = {
  'elysia-bun': 'Elysia บน Bun',
  'nestjs-bun': 'NestJS บน Bun',
  'nestjs-node': 'NestJS บน Node.js',
}
const ROUTE_NAMES: Record<Route, string> = {
  ping: 'ตอบทันที',
  product: '1 query',
  order: '4 query',
  create: 'ธุรกรรม',
}
const VARIANT_NAMES: Record<Variant, string> = {
  none: 'ไม่ใส่อะไร',
  opentelemetry: 'OpenTelemetry มาตรฐาน',
  vitthas: 'Vitthas',
  silent: 'Vitthas ตอนตัวรับไม่ตอบ',
}
/** The charts compare the three main variants. The silent collector is in the tables. */
const CHARTED: { variant: Variant; series: Series }[] = [
  { variant: 'none', series: { name: VARIANT_NAMES.none, color: '#257de0' } },
  { variant: 'opentelemetry', series: { name: VARIANT_NAMES.opentelemetry, color: '#f47230' } },
  { variant: 'vitthas', series: { name: VARIANT_NAMES.vitthas, color: '#00b894' } },
]
const INSTRUMENTED = VARIANTS.filter((variant) => variant !== 'none')

export function overheadReport({ data: { sdkVersion, samples } }: Measured<OverheadResults>) {
  const rowsOf = (cells: (app: App, route: Route) => string[]) =>
    APPS.flatMap((app) => ROUTES.map((route) => [APP_NAMES[app], ROUTE_NAMES[route], ...cells(app, route)]))
  const added = (read: (route: Route) => (sample: Sample) => number, digits: number) =>
    table(
      ['แอป', 'งาน', VARIANT_NAMES.none, ...INSTRUMENTED.map((variant) => `${VARIANT_NAMES[variant]} เพิ่ม`)],
      rowsOf((app, route) => [
        number(compareWithNone(samples, app, 'vitthas', read(route)).base.mean, digits),
        ...INSTRUMENTED.map((variant) =>
          interval(compareWithNone(samples, app, variant, read(route)).added, digits),
        ),
      ]),
    )
  const chartOf = (axis: string, read: (route: Route) => (sample: Sample) => number) =>
    groupedBars({
      axis,
      series: CHARTED.map(({ series }) => series),
      panels: APPS.map((app) => ({
        title: APP_NAMES[app],
        groups: ROUTES.map((route) => ({
          label: ROUTE_NAMES[route],
          values: CHARTED.map(({ variant }) => compareWithNone(samples, app, variant, read(route)).value),
        })),
      })),
    })

  const average = (app: App, variant: Variant, read: (sample: Sample) => number) =>
    mean(samples.filter((sample) => sample.app === app && sample.variant === variant).map(read))
  const resources = table(
    [
      'แอป',
      'แบบ',
      'CPU ที่ 400 คำขอต่อวินาที',
      'หน่วยความจำ (MB)',
      'span ต่อคำขอ',
      'ข้อมูลที่ส่งต่อคำขอ (ไบต์)',
    ],
    APPS.flatMap((app) =>
      VARIANTS.map((variant) => [
        APP_NAMES[app],
        VARIANT_NAMES[variant],
        percent(average(app, variant, ({ steady }) => steady.cpuShare)),
        number(average(app, variant, ({ memoryMb }) => memoryMb)),
        number(
          average(app, variant, ({ steady }) => steady.spansPerRequest),
          1,
        ),
        number(average(app, variant, ({ steady }) => steady.bytesPerRequest)),
      ]),
    ),
  )
  const failed = samples.reduce(
    (total, { steady, peak }) =>
      total + steady.failed + Object.values(peak).reduce((sum, load) => sum + load.failed, 0),
    0,
  )

  return {
    charts: {
      'overhead-latency': chartOf('มัธยฐานของเวลาตอบ (ms)', (route) => READ.latency(route, 'p50')),
      'overhead-cpu': chartOf('CPU ต่อคำขอ (µs)', READ.cpu),
    },
    markdown: `## Overhead ของ SDK

วัดแอปเดียวกันสี่แบบ คือไม่ใส่ SDK, ใส่ OpenTelemetry มาตรฐาน, ใส่ Vitthas (SDK รุ่น ${sdkVersion}) และใส่ Vitthas ตอนที่ตัวรับไม่ตอบ แต่ละแบบมีงานสี่ระดับ ตั้งแต่ตอบทันทีจนถึงธุรกรรมที่เขียน PostgreSQL แอปได้ CPU หนึ่งตัวเป็นของตัวเอง ส่วนฐานข้อมูล ตัวยิงโหลด (k6) และตัวรับใช้ CPU ที่เหลือ

โหลดปกติคือ 400 คำขอต่อวินาที ใช้ดูเวลาตอบ โหลดสูงสุดยิงทีละงานเต็มกำลัง ใช้คิด CPU ต่อคำขอ วัด ${Math.max(...samples.map(({ round }) => round))} รอบ ทุกรอบวัดครบทุกแบบในลำดับสุ่มแล้วเทียบภายในรอบเดียวกัน ตัวเลขในวงเล็บคือช่วงความเชื่อมั่น 95% ของผลต่างที่จับคู่แล้ว มีคำขอที่ล้มเหลวหรือยิงไม่ทันรวม ${failed} คำขอ

![มัธยฐานของเวลาตอบ](overhead-latency.png)

### มัธยฐานของเวลาตอบที่โหลดปกติ (ms)

${added((route) => READ.latency(route, 'p50'), 2)}

### เปอร์เซ็นไทล์ที่ 95 ของเวลาตอบที่โหลดปกติ (ms)

${added((route) => READ.latency(route, 'p95'), 2)}

![CPU ต่อคำขอ](overhead-cpu.png)

### CPU ต่อหนึ่งคำขอที่โหลดสูงสุด (µs)

${added(READ.cpu, 0)}

### คำขอต่อวินาทีเมื่อแอปได้ CPU หนึ่งตัวเต็ม

คิดจาก CPU ต่อคำขอ เพราะบางงานฐานข้อมูลเต็มก่อนแอป ในวงเล็บคือสัดส่วนที่เหลือเมื่อเทียบกับแอปที่ไม่ใส่ SDK

${table(
  ['แอป', 'งาน', ...VARIANTS.map((variant) => VARIANT_NAMES[variant])],
  rowsOf((app, route) =>
    VARIANTS.map((variant) => {
      const { base, value } = compareWithNone(samples, app, variant, READ.capacity(route))
      return variant === 'none'
        ? number(value.mean)
        : `${number(value.mean)} (${percent(value.mean / base.mean)})`
    }),
  ),
)}

### ทรัพยากรและข้อมูลที่ส่ง

${resources}`,
  }
}
