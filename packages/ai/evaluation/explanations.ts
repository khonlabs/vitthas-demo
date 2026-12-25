/**
 * วัดว่าคำอธิบายจาก AI แต่งข้อมูลแค่ไหน และตัวตรวจจับได้เท่าไร พิมพ์เป็นตาราง Markdown สำหรับเล่ม
 *
 *   bun run eval:explanations                                    ใช้คำตอบที่บันทึกไว้ ไม่ต้องมี key
 *   AI_API_KEY=... bun run eval:explanations --ask               ถาม Claude เรื่องที่ยังไม่มีคำตอบแล้วบันทึก
 *   ... --ask --provider google --model gemini-3.8-flash         ถามผู้ให้บริการอื่น
 *   ... --ask --provider compatible --model qwen3:8b --base-url http://localhost:11434/v1
 *
 * แก้คำสั่งใน `prompt.ts` แล้วให้ลบไฟล์ใน `answers` ก่อนถามใหม่
 */
import { parseArgs } from 'node:util'
import { AiProviderSchema } from '@vitthas/contracts'
import { recordAnswers } from './ask'
import { ISSUES, type Recording, recordings } from './corpus'
import { answeredIn, CHECKS, caughtBy, FABRICATIONS, fabricate } from './score'

const { values } = parseArgs({
  options: {
    ask: { type: 'boolean', default: false },
    provider: { type: 'string', default: 'anthropic' },
    model: { type: 'string', default: 'claude-opus-5-6' },
    'base-url': { type: 'string' },
  },
})

if (values.ask)
  await recordAnswers({
    provider: AiProviderSchema.parse(values.provider),
    model: values.model,
    apiKey: process.env.AI_API_KEY ?? null,
    baseUrl: values['base-url'] ?? null,
  })

const percent = (part: number, whole: number) => `${((part / whole) * 100).toFixed(1)}%`
const average = (numbers: number[]) => numbers.reduce((sum, value) => sum + value, 0) / numbers.length

function modelRow(recording: Recording) {
  const answered = answeredIn(recording)
  const answers = recording.answers.filter((answer) => answer !== null)
  const statements = answered.reduce(
    (sum, { content }) =>
      sum + 1 + content.claims.length + content.nextSteps.length + content.unknowns.length,
    0,
  )
  const rejected = answered.flatMap(({ review }) => review.problems).length
  const again = answered.filter(({ review }) => !review.supported).length
  const tokens = [average(answers.map((a) => a.inputTokens)), average(answers.map((a) => a.outputTokens))]
  return `| ${[
    recording.model,
    `${answered.length}/${ISSUES.length}`,
    statements,
    `${rejected} (${percent(rejected, statements)})`,
    again,
    tokens.map(Math.round).join(' / '),
    `${average(answers.map((a) => a.tookMs / 1000)).toFixed(0)} s`,
  ].join(' | ')} |`
}

const recorded = recordings()

console.log('คำตอบแรกของแต่ละโมเดลก่อนผ่านตัวตรวจ\n')
console.log('| โมเดล | ปัญหาที่ตอบได้ | ข้อความทั้งหมด | ข้อที่ถูกตัด | ต้องถามใหม่ | token เข้า / ออก | เวลาเฉลี่ย |')
console.log('| --- | --- | --- | --- | --- | --- | --- |')
for (const recording of recorded) console.log(modelRow(recording))

console.log('\nแก้ข้อความที่ถูกต้องให้ผิดหนึ่งจุด แล้วดูว่าแต่ละวิธีจับได้กี่ส่วน\n')
console.log(`| สิ่งที่แต่งขึ้น | จำนวน | ${Object.keys(CHECKS).join(' | ')} |`)
console.log(`| --- | --- |${' --- |'.repeat(Object.keys(CHECKS).length)}`)
for (const kind of Object.keys(FABRICATIONS)) {
  const cases = fabricate(recorded, kind)
  const caught = Object.values(CHECKS).map((check) => percent(caughtBy(check, cases), cases.length))
  console.log(`| ${[kind, cases.length, ...caught].join(' | ')} |`)
}

console.log('\nข้อที่ถูกตัดและเหตุผล ใช้ตรวจด้วยตาว่าตัดถูกหรือไม่\n')
for (const recording of recorded)
  for (const { title, review } of answeredIn(recording))
    for (const problem of review.problems) console.log(`- ${recording.model} | ${title}\n  ${problem}`)
