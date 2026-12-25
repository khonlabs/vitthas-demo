import { fingerprintOf, groupingOf } from '../src/fingerprint'
import { parseStack } from '../src/stack'
import type { Occurrence } from './score'

/** วิธีที่ระบบใช้จริง */
export const vitthas = ({ app, type, message, stacktrace, route }: Occurrence) =>
  fingerprintOf(app, groupingOf({ type, message, stack: parseStack(stacktrace), route }))

const appFrames = (stacktrace: string, count: number) =>
  parseStack(stacktrace)
    .filter((frame) => frame.inApp)
    .slice(0, count)
    .map(({ fn, file }) => `${fn} @ ${file}`)

/** วิธีที่ใช้กันทั่วไป ไว้เทียบว่าส่วนที่เพิ่มเข้ามาช่วยได้แค่ไหน */
export const STRATEGIES: Record<string, (occurrence: Occurrence) => string> = {
  ชนิดอย่างเดียว: ({ type }) => type,
  ชนิดและข้อความตรงตัว: ({ type, message }) => `${type}\n${message}`,
  'stack trace ตรงตัว': ({ stacktrace }) => stacktrace,
  ชนิดและทุกเฟรมของแอป: ({ type, stacktrace }) =>
    [type, ...appFrames(stacktrace, Number.POSITIVE_INFINITY)].join('\n'),
  ชนิดและเฟรมบนสุดของแอป: ({ type, stacktrace }) => [type, ...appFrames(stacktrace, 1)].join('\n'),
  Vitthas: vitthas,
}
