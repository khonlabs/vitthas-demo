import type { StackFrame } from '@vitthas/contracts'

const MAX_FRAMES = 50

/** `at fn (file:line:col)` หรือ `at file:line:col` ของ V8 ชื่อแฝงใน `[as x]` เปลี่ยนตามผู้เรียกจึงตัดทิ้ง */
const V8_FRAME =
  /^\s*at (?:async )?(?:(?<fn>.+?)(?: \[as [^\]]+\])? \()?(?<file>.+?):(?<line>\d+)(?::\d+)?\)?$/

const LIBRARY = /(?:^node:|^bun:|^internal\/|(?:^|[\\/])node_modules[\\/]|^native$|^<anonymous>$)/

/** ตัด path ของเครื่องออก ติดตั้งคนละที่จึงได้ไฟล์ชื่อเดียวกัน ถ้าไม่พบโฟลเดอร์โค้ดให้เหลือโฟลเดอร์สุดท้าย */
const relativeFile = (file: string) =>
  /(?:.*[\\/])?((?:src|dist|build)[\\/].+)$/.exec(file)?.[1] ?? file.split(/[\\/]/).slice(-2).join('/')

/** แกะ stack trace ของ JavaScript ภาษาอื่นได้รายการว่าง และ fingerprint จะใช้ชนิด ข้อความ และ route */
export function parseStack(stacktrace: string): StackFrame[] {
  const frames: StackFrame[] = []
  for (const line of stacktrace.split('\n')) {
    const groups = V8_FRAME.exec(line)?.groups
    if (!groups?.file) continue
    const inApp = !LIBRARY.test(groups.file)
    frames.push({
      fn: groups.fn ?? '<anonymous>',
      file: inApp ? relativeFile(groups.file) : groups.file.replace(/^.*node_modules[\\/]/, ''),
      line: Number(groups.line),
      inApp,
    })
    if (frames.length === MAX_FRAMES) break
  }
  return frames
}
