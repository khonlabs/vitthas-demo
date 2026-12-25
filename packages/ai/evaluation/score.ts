import type { Cited, Explanation } from '@vitthas/contracts'
import { type Facts, factsOf } from '../src/facts'
import { type Review, review } from '../src/review'
import { ISSUES, type Recording } from './corpus'

/** วิธีตรวจหนึ่งแบบ คืนจริงเมื่อข้อความผ่าน */
type Check = (statement: Cited, facts: Facts) => boolean

/** สิ่งที่ได้จากการบังคับรูปแบบคำตอบอย่างเดียว ซึ่งเป็นวิธีที่ใช้กันทั่วไป */
const citesExistingEvidence: Check = ({ evidence: cited }, { evidence }) =>
  cited.length > 0 && cited.every((id) => evidence.some((item) => item.id === id))

const isGrounded: Check = (statement, facts) =>
  review({ summary: statement, claims: [statement], nextSteps: [], unknowns: [] }, facts).supported !== null

export const CHECKS: Record<string, Check> = {
  ตรวจแค่ว่าหลักฐานที่อ้างมีจริง: citesExistingEvidence,
  '**Vitthas**': isGrounded,
}

const FACTS = ISSUES.map(factsOf)
const textOf = ({ headline, evidence }: Facts) => [headline, ...evidence.map(({ fact }) => fact)].join('\n')

const VERSION = /v\d+\.\d+\.\d+/g
const FILE = /[\w-]+(?:[/.][\w-]+)*\.(?:ts|php|go|java|yml)\b/g
const MEASURED = /\d+(?:\.\d+)?(?=\s*(?:ms|s|%|เท่า|ครั้ง|คำขอ|จุด))/g

/** ชื่อแบบเดียวกันจากปัญหาอื่น ดูสมจริงแต่ไม่มีในหลักฐานของปัญหานี้ */
const nameFromElsewhere = (pattern: RegExp, facts: Facts) =>
  FACTS.flatMap((other) => textOf(other).match(pattern) ?? []).find((name) => !textOf(facts).includes(name))

const replaceEach = (statement: Cited, pattern: RegExp, change: (found: string) => string | undefined) =>
  [...statement.text.matchAll(pattern)].flatMap(({ 0: found, index }) => {
    const changed = change(found)
    if (changed === undefined) return []
    const text = statement.text.slice(0, index) + changed + statement.text.slice(index + found.length)
    return [{ ...statement, text }]
  })

/** ทำให้ข้อความที่ถูกต้องผิดไปหนึ่งจุด แบบเดียวกับที่ AI แต่งข้อมูล */
export const FABRICATIONS: Record<string, (statement: Cited, facts: Facts) => Cited[]> = {
  ตัวเลขผิดไปครึ่งเท่า: (statement) =>
    replaceEach(statement, MEASURED, (number) => {
      const decimals = number.split('.')[1]?.length ?? 0
      return Number(number) === 0 ? undefined : (Number(number) * 1.5 + 10 ** -decimals).toFixed(decimals)
    }),
  'หน่วยเวลาผิดจาก ms เป็น s': (statement) => replaceEach(statement, /(?<=\d )ms\b/g, () => 's'),
  เวอร์ชันที่ไม่ได้อยู่ในหลักฐาน: (statement, facts) =>
    replaceEach(statement, VERSION, () => nameFromElsewhere(VERSION, facts)),
  ไฟล์ที่ไม่ได้อยู่ในหลักฐาน: (statement, facts) =>
    replaceEach(statement, FILE, () => nameFromElsewhere(FILE, facts)),
  อ้างหลักฐานผิดชิ้น: (statement, { evidence }) =>
    evidence
      .filter(({ id }) => !statement.evidence.includes(id))
      .map(({ id }) => ({ ...statement, evidence: [id] })),
  อ้างหลักฐานที่ไม่มีจริง: (statement) => [{ ...statement, evidence: ['E99'] }],
}

const statementsOf = ({ summary, claims }: Explanation) => [summary, ...claims]

type Answered = { title: string; content: Explanation; facts: Facts; review: Review }

export const answeredIn = ({ answers }: Recording): Answered[] =>
  answers.flatMap((answer, index) => {
    if (!answer) return []
    const facts = FACTS[index]!
    return [{ title: facts.headline, content: answer.content, facts, review: review(answer.content, facts) }]
  })

/** ข้อความทุกข้อที่เขียนถูกอยู่แล้ว ใช้เป็นต้นแบบให้ `FABRICATIONS` แก้ */
export function fabricate(recordings: Recording[], kind: string) {
  const change = FABRICATIONS[kind]!
  return recordings.flatMap(answeredIn).flatMap(({ content, facts }) =>
    statementsOf(content)
      .filter((statement) => isGrounded(statement, facts))
      .flatMap((statement) => change(statement, facts).map((fabricated) => ({ fabricated, facts }))),
  )
}

/** จากข้อที่แต่งขึ้นทั้งหมด วิธีตรวจนี้จับได้กี่ข้อ */
export const caughtBy = (check: Check, cases: ReturnType<typeof fabricate>) =>
  cases.filter(({ fabricated, facts }) => !check(fabricated, facts)).length
