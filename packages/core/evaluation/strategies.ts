import { fingerprintOf, groupingOf } from '../src/fingerprint'
import { parseStack } from '../src/stack'
import type { Occurrence } from './score'

/** The method the system uses */
export const vitthas = ({ app, type, message, stacktrace, route }: Occurrence) =>
  fingerprintOf(app, groupingOf({ type, message, stack: parseStack(stacktrace), route }))

const appFrames = (stacktrace: string, count: number) =>
  parseStack(stacktrace)
    .filter((frame) => frame.inApp)
    .slice(0, count)
    .map(({ fn, file }) => `${fn} @ ${file}`)

/** Common methods, to show how much the extra steps help */
export const STRATEGIES: Record<string, (occurrence: Occurrence) => string> = {
  'Type only': ({ type }) => type,
  'Type and exact message': ({ type, message }) => `${type}\n${message}`,
  'Exact stack trace': ({ stacktrace }) => stacktrace,
  'Type and every app frame': ({ type, stacktrace }) =>
    [type, ...appFrames(stacktrace, Number.POSITIVE_INFINITY)].join('\n'),
  'Type and top app frame': ({ type, stacktrace }) => [type, ...appFrames(stacktrace, 1)].join('\n'),
  Vitthas: vitthas,
}
