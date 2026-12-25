import type { StackFrame } from '@vitthas/contracts'

const MAX_FRAMES = 50

/** V8's `at fn (file:line:col)` or `at file:line:col`. The alias in `[as x]` changes with the caller, so it is dropped. */
const V8_FRAME =
  /^\s*at (?:async )?(?:(?<fn>.+?)(?: \[as [^\]]+\])? \()?(?<file>.+?):(?<line>\d+)(?::\d+)?\)?$/

const LIBRARY = /(?:^node:|^bun:|^internal\/|(?:^|[\\/])node_modules[\\/]|^native$|^<anonymous>$)/

/** Drops the machine's path, so different install locations give the same file name. Without a known code folder, keeps the last folder. */
const relativeFile = (file: string) =>
  /(?:.*[\\/])?((?:src|dist|build)[\\/].+)$/.exec(file)?.[1] ?? file.split(/[\\/]/).slice(-2).join('/')

/** Parses a JavaScript stack trace. Other languages give an empty list, and the fingerprint uses the type, message and route instead. */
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
