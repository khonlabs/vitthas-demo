import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Explanation } from '@vitthas/contracts'
import type { Subject } from '../src/facts'
import issues from './issues.json'

/** ปัญหาที่ตัวตรวจจับพบในระบบจำลองทั้งสามระบบ เก็บด้วย `collect.ts` */
export const ISSUES = issues as Subject[]

/** คำตอบดิบก่อนผ่านตัวตรวจ `answers` เรียงตรงกับ `ISSUES` ตัวที่เป็น null คือยังไม่มีคำตอบ */
export type Recording = {
  model: string
  answers: ({ content: Explanation; inputTokens: number; outputTokens: number; tookMs: number } | null)[]
}

const FOLDER = join(import.meta.dir, 'answers')
const fileOf = (model: string) => join(FOLDER, `${model.replace(/[^\w.-]/g, '-')}.json`)
const read = (file: string): Recording => JSON.parse(readFileSync(file, 'utf8'))

export const recordings = () => readdirSync(FOLDER).map((name) => read(join(FOLDER, name)))

export const recordingOf = (model: string): Recording =>
  existsSync(fileOf(model)) ? read(fileOf(model)) : { model, answers: ISSUES.map(() => null) }

export const saveRecording = (recording: Recording) =>
  writeFileSync(fileOf(recording.model), JSON.stringify(recording, null, 1))
