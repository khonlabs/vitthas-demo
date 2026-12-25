import type { Evidence, Issue, StackFrame } from '@vitthas/contracts'
import { type MessagePart, messageParts, ms, percent } from '@vitthas/core'

/** deploy ใหญ่ ๆ แก้หลายร้อยไฟล์ รายชื่อทั้งหมดไม่ช่วยให้อธิบายได้ดีขึ้น */
const FILES = 60
const MAX_TEXT = 2_000

/** สิ่งที่ AI ได้เห็นและใช้ตรวจคำตอบ ข้อความชุดเดียวกันทั้งสองขั้น */
export type Facts = {
  headline: string
  /** รหัสหลักฐานกับข้อเท็จจริงของหลักฐานนั้น */
  evidence: { id: string; fact: string }[]
}

const list = (items: string[], limit: number) =>
  [...items.slice(0, limit), ...(items.length > limit ? [`และอีก ${items.length - limit} รายการ`] : [])].join(
    ', ',
  )

/** AI ไม่ต้องคำนวณเอง ตัวเลขทุกตัวที่ควรพูดถึงจึงอยู่ในข้อเท็จจริงแล้ว */
function changeOf(before: number, after: number, difference: string, relative: boolean) {
  if (before === after) return 'เท่าเดิม'
  const change = `${after > before ? 'เพิ่มขึ้น' : 'ลดลง'} ${difference}`
  if (before === 0) return change
  const growth = relative ? ` คิดเป็น ${Math.round((Math.abs(after - before) / before) * 100)}%` : ''
  return `${change}${growth} หรือ ${(after / before).toFixed(1)} เท่าของเดิม`
}

type MetricEvidence = Extract<Evidence, { type: 'metric' }>

const METRICS: Record<MetricEvidence['metric'], (label: string) => string> = {
  p95: (label) => `p95 ของ ${label}`,
  error_rate: (label) => `สัดส่วนคำขอที่ล้มเหลวของ ${label}`,
  layer_time: (label) => `เวลาเฉลี่ยต่อคำขอที่ใช้ในชั้น ${label}`,
}

function metricFact({ metric, label, unit, before, after, sampleSize }: MetricEvidence) {
  const show = unit === 'ms' ? ms : percent
  const distance = Math.abs(after - before)
  const difference = unit === 'ms' ? ms(distance) : `${(distance * 100).toFixed(1)} จุด`
  return [
    `${METRICS[metric](label)} ก่อน deploy ${show(before)} จาก ${sampleSize.before} คำขอ`,
    `หลัง deploy ${show(after)} จาก ${sampleSize.after} คำขอ`,
    changeOf(before, after, difference, unit === 'ms'),
  ].join(' ')
}

const frameOf = ({ fn, file, line }: StackFrame) => `${fn} (${file}:${line})`

/** รหัสอย่าง HTTP 503 หรือ SQLSTATE 40001 ช่วยหาสาเหตุ ส่วนเบอร์โทรศัพท์และเลขบัญชียาวกว่านี้ */
const MAX_CODE_DIGITS = 5
const isCode = ({ kind, text }: MessagePart) =>
  kind === 'num' && text.replace(/\D/g, '').length <= MAX_CODE_DIGITS

/** ข้อความผิดพลาดมีข้อมูลของผู้ใช้ปนได้ เช่นอีเมล จึงแทนค่าก่อนส่งออกนอกระบบ */
const withoutValues = (message: string) =>
  messageParts(message.slice(0, MAX_TEXT))
    .map((part) => (part.kind === null || isCode(part) ? part.text : `<${part.kind}>`))
    .join('')

function factOf(item: Evidence): string {
  switch (item.type) {
    case 'metric':
      return metricFact(item)
    case 'deployment': {
      const { service, version, previousVersion, commit, message, filesChanged } = item.deploy
      return [
        `deploy ${service} เวอร์ชัน ${version}`,
        ...(previousVersion ? [`แทนเวอร์ชัน ${previousVersion}`] : []),
        ...(commit ? [`commit ${commit}`] : []),
        ...(message ? [`ข้อความ commit: ${message.slice(0, MAX_TEXT)}`] : []),
        filesChanged.length > 0 ? `ไฟล์ที่เปลี่ยน: ${list(filesChanged, FILES)}` : 'ไม่มีข้อมูลว่าไฟล์ไหนเปลี่ยน',
      ].join(' ')
    }
    case 'span':
      return `ใน trace ตัวอย่าง ขั้นตอน ${item.label.slice(0, MAX_TEXT)} ใช้เวลา ${ms(item.durationMs)}`
    case 'repeated_query':
      return [
        `ใน trace ตัวอย่าง คำขอเดียวส่ง query เดียวกัน ${item.count} ครั้ง`,
        `รวม ${ms(item.totalMs)} เฉลี่ยครั้งละ ${ms(item.totalMs / item.count)}`,
        `query: ${item.statement.slice(0, MAX_TEXT)}`,
      ].join(' ')
    case 'exception':
      return [
        `ข้อผิดพลาด ${item.exceptionType} เกิด ${item.count} ครั้ง ที่ขั้นตอน ${item.thrownIn}`,
        `ข้อความ: ${withoutValues(item.message)}`,
        item.stack.length > 0
          ? `ตำแหน่งในโค้ดเรียงจากจุดที่พัง: ${item.stack.map(frameOf).join(', ')}`
          : 'ไม่มีข้อมูลตำแหน่งในโค้ด',
      ].join(' ')
    case 'dependency': {
      const { target, typicalMs, share, usualMs, sampleSize } = item
      return [
        `คำขอทั่วไปรอ ${target} ${ms(typicalMs)} คิดเป็น ${percent(share)} ของเวลาทั้งคำขอ วัดจาก ${sampleSize} คำขอ`,
        usualMs === null
          ? 'ช้าแบบนี้ตลอดช่วงที่มีข้อมูล'
          : `ช่วงปกติรอ ${ms(usualMs)} ${changeOf(usualMs, typicalMs, ms(Math.abs(typicalMs - usualMs)), false)}`,
      ].join(' ')
    }
  }
}

export type Subject = Pick<Issue, 'kind' | 'title' | 'evidence'>

export const factsOf = ({ kind, title, evidence }: Subject): Facts => ({
  headline: kind === 'error' ? withoutValues(title) : title,
  evidence: evidence.map((item) => ({ id: item.id, fact: factOf(item) })),
})
