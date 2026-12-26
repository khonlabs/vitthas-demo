import { type DetectionResults, type Run, scoreRun } from '../detection/score'
import { INCIDENTS } from '../incidents/incidents'
import type { Measured } from '../lib/results'
import { CAUSES } from './causes'
import { dotRows } from './chart'
import { number, table } from './table'

const MINUTE = 60_000
const COLORS = ['#257de0', '#f47230', '#00b894']
const KIND_NAMES = {
  latency_regression: 'ช้าลงหลัง deploy',
  error_rate_regression: 'ล้มเหลวมากขึ้นหลัง deploy',
  error: 'ข้อผิดพลาด',
  repeated_query: 'query ซ้ำ',
  slow_dependency: 'บริการภายนอกช้า',
} as const

const score = (runs: Run[]) => runs.map((run) => ({ run, ...scoreRun(run) }))

function totalsOf(scored: ReturnType<typeof score>) {
  const found = scored.flatMap((run) => run.found)
  return {
    expected: found.length,
    found: found.filter(({ reported }) => reported).length,
    blamedRight: found.filter(({ blameRight }) => blameRight).length,
    wrong: scored.flatMap(({ wrong }) => wrong).length,
    otherErrors: scored.flatMap(({ otherErrors }) => otherErrors),
  }
}

/** `before` is the same experiment before ADR 0024, kept to show what the change did. */
export function detectionReport(
  { data: { runs, storage } }: Measured<DetectionResults>,
  before: Measured<DetectionResults>,
) {
  const percents = [...new Set(runs.map(({ keptPercent }) => keptPercent))]
  const minutesOf = (run: Run, reportedAt: number) => (reportedAt - run.incidentAt!) / MINUTE
  const rows = INCIDENTS.flatMap(({ id, expected }) =>
    expected.map(({ kind, route }, i) => ({
      cause: CAUSES[id]!,
      label: `${KIND_NAMES[kind as keyof typeof KIND_NAMES]} ${route}`,
      results: percents.map((keptPercent) => {
        const run = runs.find(
          (candidate) => candidate.incident === id && candidate.keptPercent === keptPercent,
        )!
        const { reported, blameRight } = scoreRun(run).found[i]!
        return { minutes: reported && minutesOf(run, reported.reportedAt), blameRight }
      }),
    })),
  )
  const scored = score(runs)
  const totals = totalsOf(scored)
  const totalsBefore = totalsOf(score(before.data.runs))
  const deploys = runs.reduce((total, run) => total + run.deploys, 0)
  const wrong = scored.flatMap(({ run, wrong }) =>
    wrong.map(({ kind, title, blames }) => [
      run.incident ? CAUSES[run.incident]! : 'ไม่มีปัญหา',
      `${run.keptPercent}%`,
      `${kind} ${title}`,
      blames ? `${blames.service} ${blames.version}` : 'ไม่โทษ deploy',
    ]),
  )
  const kept = percents.map((keptPercent) => `เก็บ trace ปกติ ${keptPercent}%`)
  return {
    charts: {
      'detection-time': dotRows({
        axis: 'นาทีตั้งแต่ปัญหาเริ่มจนระบบแจ้ง',
        series: kept.map((name, i) => ({ name: name.replace('trace ปกติ ', ''), color: COLORS[i]! })),
        rows: rows.map(({ cause, label, results }) => ({
          label: cause,
          detail: label,
          values: results.map(({ minutes }) => minutes),
        })),
      }),
    },
    markdown: `## การตรวจจับปัญหากับแอปจริง

เปิดร้านค้าออนไลน์ที่มีบริการ NestJS เรียกบริการ Elysia พร้อม PostgreSQL และผู้ให้บริการภายนอกจำลอง แต่ละร้านมีลูกค้าใช้ราว 4 คำขอต่อวินาทีเป็นเวลา 24 นาที ระหว่างนั้น deploy รุ่นที่ปกติดีก่อนและหลังปัญหา ปัญหาหกแบบมาจากการแก้โค้ด สองแบบมาจากผู้ให้บริการชำระเงิน และมีร้านที่ไม่มีปัญหาเป็นตัวเทียบ ทำสามรอบ รอบละเก้าร้าน แต่ละรอบเก็บ trace ของคำขอปกติไว้ไม่เท่ากัน

${runs.length} ร้าน มี deploy รวม ${deploys} ครั้ง เป็น deploy ที่ทำให้พังจริง ${runs.filter(({ culprit }) => culprit).length} ครั้ง
ปัญหาที่ต้องแจ้ง ${totals.expected} รายการ พบ ${totals.found} รายการ บอก deploy ต้นเหตุถูก ${totals.blamedRight} รายการ แจ้งเกิน ${totals.wrong} รายการ

ตัวเลขนี้ไม่นับข้อผิดพลาดจริงอีก ${totals.otherErrors.length} รายการที่เกิดกับคำขอระหว่างบริการเริ่มใหม่เพราะ deploy ในจำนวนนี้ ${totals.otherErrors.filter(({ blames }) => blames).length} รายการโทษ deploy ของบริการที่เป็นฝ่ายเรียก แทนบริการที่เริ่มใหม่

![เวลาที่ใช้ตรวจพบ](detection-time.png)

### นาทีที่ใช้ตรวจพบ

${table(
  ['ปัญหา', 'สิ่งที่ต้องแจ้ง', ...kept],
  rows.map(({ cause, label, results }) => [
    cause,
    label,
    ...results.map(({ minutes, blameRight }) =>
      minutes === undefined ? 'ไม่พบ' : `${number(minutes, 1)}${blameRight ? '' : ' (โทษ deploy ผิด)'}`,
    ),
  ]),
)}
${wrong.length > 0 ? `\n### สิ่งที่แจ้งเกิน\n\n${table(['ปัญหาในร้าน', 'เก็บ trace ปกติ', 'สิ่งที่แจ้ง', 'deploy ที่โทษ'], wrong)}\n` : ''}
### ก่อนและหลังแก้การโทษ deploy

การวัดครั้งแรกพบว่าระบบโทษ deploy ที่ไม่ได้ทำให้พัง เมื่อผู้ให้บริการภายนอกมีปัญหาหลัง deploy นั้นไม่กี่นาที จึงแก้ตาม [ADR 0024](../../docs/wiki/decisions/0024-blame-only-what-changed-with-the-deploy.md) แล้ววัดซ้ำด้วยการทดลองเดิม

${table(
  ['', 'ก่อนแก้', 'หลังแก้'],
  [
    [
      'พบปัญหา',
      `${totalsBefore.found} จาก ${totalsBefore.expected}`,
      `${totals.found} จาก ${totals.expected}`,
    ],
    [
      'บอก deploy ต้นเหตุถูก',
      `${totalsBefore.blamedRight} จาก ${totalsBefore.expected}`,
      `${totals.blamedRight} จาก ${totals.expected}`,
    ],
    ['แจ้งเกิน', number(totalsBefore.wrong), number(totals.wrong)],
  ],
)}

### พื้นที่ใน ClickHouse ของทุกร้านรวมกัน

${table(
  ['ตาราง', 'แถว', 'ขนาด (KB)', 'ไบต์ต่อแถว'],
  storage.map(({ table: name, rows: count, bytes }) => [
    name,
    number(count),
    number(bytes / 1024),
    number(bytes / count, 1),
  ]),
)}`,
  }
}
