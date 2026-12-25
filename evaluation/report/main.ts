/**
 * Builds the tables and charts from the saved results. Can run any time without measuring again.
 * Everything it writes is in Thai, because it goes into chapter 4 of the thesis.
 *
 *   bun run eval:report
 */
import { join } from 'node:path'
import { RESULTS, readResults } from '../lib/results'
import { readSessions } from '../root-cause/session'
import { capacityReport } from './capacity'
import { saveChart } from './chart'
import { detectionReport } from './detection'
import { overheadReport } from './overhead'
import { rootCauseReport } from './root-cause'

const sessions = await readSessions()
const ungraded = sessions
  .flatMap(({ answers }) => answers)
  .filter(({ causeCorrect }) => causeCorrect === null)
if (ungraded.length > 0)
  throw new Error(`${ungraded.length} answers are not graded yet. Run bun run study:grade first.`)

const reports: { charts: Record<string, string>; markdown: string }[] = [
  overheadReport(await readResults('overhead')),
  capacityReport(await readResults('capacity')),
  detectionReport(await readResults('detection')),
]
// A confidence interval needs at least two participants.
if (sessions.length > 1) reports.push(rootCauseReport(sessions))

for (const { charts } of reports)
  for (const [name, svg] of Object.entries(charts)) await saveChart(RESULTS, name, svg)
await Bun.write(
  join(RESULTS, 'report.md'),
  `# ผลการประเมิน

สร้างจากไฟล์ผลด้วย \`bun run eval:report\` ห้ามแก้ด้วยมือ วิธีวัดและการอ่านผลอยู่ใน [หน้าประเมินผล](../../docs/wiki/evaluation.md)

${reports.map(({ markdown }) => markdown).join('\n\n')}

## ข้อจำกัด

- ทุกอย่างวัดบนเครื่องเดียวที่แบ่ง CPU กัน ไม่ใช่แยกเครื่อง ค่าสัมบูรณ์เปลี่ยนตาม CPU ให้ใช้เทียบระหว่างแบบ
- แอปที่ใช้วัด overhead ทำงานน้อยกว่าแอปทั่วไป สัดส่วนที่ช้าลงในแอปจริงจึงน้อยกว่าในตาราง
- ปัญหาที่ใช้วัดการตรวจจับเขียนโดยคนทำโครงงาน และเกิดครั้งละเรื่อง
`,
)
console.log(`Wrote ${join(RESULTS, 'report.md')}`)
