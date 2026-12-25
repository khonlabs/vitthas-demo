import { analyze } from '../root-cause/analysis'
import type { Tool } from '../root-cause/plan'
import type { Session } from '../root-cause/session'
import { CAUSES } from './causes'
import { dotRows, type Series } from './chart'
import { interval, number, percent, table } from './table'

const TOOLS: Record<Tool, Series> = {
  log: { name: 'log', color: '#257de0' },
  vitthas: { name: 'Vitthas', color: '#f47230' },
}
const minutes = (ms: number) => ms / 60_000

export function rootCauseReport(sessions: Session[]) {
  const { tools, timeRatio, p, preferVitthas, participants, byIncident } = analyze(sessions)
  const each = (read: (tool: Tool) => string) => (Object.keys(TOOLS) as Tool[]).map(read)
  return {
    charts: {
      'root-cause-time': dotRows({
        axis: 'นาทีที่ใช้หาสาเหตุ (ค่าเฉลี่ยเรขาคณิตของแต่ละคน)',
        series: Object.values(TOOLS),
        rows: participants.map(({ participant, typicalMs }) => ({
          label: `คนที่ ${participant}`,
          values: [minutes(typicalMs.log), minutes(typicalMs.vitthas)],
        })),
      }),
    },
    markdown: `## เวลาหาสาเหตุเทียบกับ log

ผู้เข้าร่วม ${participants.length} คน เวลาที่ใช้กับ Vitthas เป็น ${interval(timeRatio, 2)} เท่าของ log (p = ${number(p, 3)} จาก Wilcoxon signed-rank) และ ${preferVitthas} คนเลือกใช้ Vitthas ถ้าเกิดปัญหาจริง

![เวลาหาสาเหตุของแต่ละคน](root-cause-time.png)

${table(
  ['', ...each((tool) => TOOLS[tool].name)],
  [
    ['มัธยฐานของเวลา (นาที)', ...each((tool) => number(minutes(tools[tool].medianMs), 1))],
    ['ตอบถูก', ...each((tool) => percent(tools[tool].correct / tools[tool].answers))],
    ['ความง่าย (1 ถึง 7)', ...each((tool) => number(tools[tool].ease, 1))],
    ['ความแน่ใจ (1 ถึง 7)', ...each((tool) => number(tools[tool].confidence, 1))],
  ],
)}

### แยกตามปัญหา

${table(
  [
    'ปัญหา',
    ...each((tool) => `มัธยฐานเมื่อใช้ ${TOOLS[tool].name} (นาที)`),
    ...each((tool) => `ตอบถูกเมื่อใช้ ${TOOLS[tool].name}`),
  ],
  byIncident.map(({ incident, tools: used }) => [
    CAUSES[incident]!,
    ...each((tool) => (used[tool] ? number(minutes(used[tool].medianMs), 1) : '-')),
    ...each((tool) => (used[tool] ? `${used[tool].correct} จาก ${used[tool].answers}` : '-')),
  ]),
)}`,
  }
}
