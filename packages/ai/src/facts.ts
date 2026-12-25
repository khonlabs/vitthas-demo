import type { Evidence, Issue, StackFrame } from '@vitthas/contracts'
import { count, type MessagePart, messageParts, ms, percent } from '@vitthas/core'

/** Large deploys change hundreds of files. The full list does not make the explanation better. */
const FILES = 60
const MAX_TEXT = 2_000

/** What the AI sees and what its answer is checked against. Both steps use the same text. */
export type Facts = {
  headline: string
  /** The evidence id and the fact it states */
  evidence: { id: string; fact: string }[]
}

const list = (items: string[], limit: number) =>
  [...items.slice(0, limit), ...(items.length > limit ? [`and ${items.length - limit} more`] : [])].join(', ')

/** The AI should not do arithmetic, so every number worth mentioning is already in the facts */
function changeOf(before: number, after: number, difference: string, relative: boolean) {
  if (before === after) return 'No change.'
  const change = `${after > before ? 'Up' : 'Down'} ${difference}`
  if (before === 0) return change
  const growth = relative ? `, a ${Math.round((Math.abs(after - before) / before) * 100)}% change` : ''
  return `${change}${growth}, to ${(after / before).toFixed(1)} times the original.`
}

type MetricEvidence = Extract<Evidence, { type: 'metric' }>

const METRICS: Record<MetricEvidence['metric'], (label: string) => string> = {
  p95: (label) => `The p95 of ${label}`,
  error_rate: (label) => `The share of failed requests to ${label}`,
  layer_time: (label) => `The average time per request spent in the ${label} layer`,
}

/** What separates before from after: the suspected deploy, or the moment when it got worse on its own */
const WITH_DEPLOY = { before: 'before the deploy', after: 'after it' }
const WITHOUT_DEPLOY = { before: 'before it got worse', after: 'since then' }

function metricFact(
  { metric, label, unit, before, after, sampleSize }: MetricEvidence,
  evidence: Evidence[],
) {
  const when = evidence.some(({ type }) => type === 'deployment') ? WITH_DEPLOY : WITHOUT_DEPLOY
  const show = unit === 'ms' ? ms : percent
  const distance = Math.abs(after - before)
  const difference = unit === 'ms' ? ms(distance) : `${(distance * 100).toFixed(1)} percentage points`
  return [
    `${METRICS[metric](label)} was ${show(before)} ${when.before}, measured on ${count(sampleSize.before, 'request')},`,
    `and ${show(after)} ${when.after}, measured on ${count(sampleSize.after, 'request')}.`,
    changeOf(before, after, difference, unit === 'ms'),
  ].join(' ')
}

const frameOf = ({ fn, file, line }: StackFrame) => `${fn} (${file}:${line})`

/** Codes such as HTTP 503 or SQLSTATE 40001 help find the cause. Phone and account numbers are longer. */
const MAX_CODE_DIGITS = 5
const isCode = ({ kind, text }: MessagePart) =>
  kind === 'num' && text.replace(/\D/g, '').length <= MAX_CODE_DIGITS

/** Error messages can contain user data such as email addresses, so values are replaced before leaving the system */
const withoutValues = (message: string) =>
  messageParts(message.slice(0, MAX_TEXT))
    .map((part) => (part.kind === null || isCode(part) ? part.text : `<${part.kind}>`))
    .join('')

function factOf(item: Evidence, evidence: Evidence[]): string {
  switch (item.type) {
    case 'metric':
      return metricFact(item, evidence)
    case 'deployment': {
      const { service, version, previousVersion, commit, message, filesChanged } = item.deploy
      const details = [
        `version ${version}`,
        ...(previousVersion ? [`replacing ${previousVersion}`] : []),
        ...(commit ? [`commit ${commit}`] : []),
      ]
      return [
        `Deploy of ${service}: ${details.join(', ')}.`,
        ...(message ? [`Commit message: ${message.slice(0, MAX_TEXT)}`] : []),
        filesChanged.length > 0
          ? `Files changed: ${list(filesChanged, FILES)}`
          : 'There is no record of which files changed.',
      ].join('\n')
    }
    case 'span':
      return `In an example trace, the step ${item.label.slice(0, MAX_TEXT)} took ${ms(item.durationMs)}.`
    case 'repeated_query':
      return [
        `In an example trace, one request ran the same query ${count(item.count, 'time')}.`,
        `The total was ${ms(item.totalMs)}, an average of ${ms(item.totalMs / item.count)} each.`,
        `Query: ${item.statement.slice(0, MAX_TEXT)}`,
      ].join('\n')
    case 'exception':
      return [
        `The error ${item.exceptionType} happened ${count(item.count, 'time')} in the step ${item.thrownIn}.`,
        `Message: ${withoutValues(item.message)}`,
        item.stack.length > 0
          ? `Code locations, starting where it failed: ${item.stack.map(frameOf).join(', ')}`
          : 'There is no record of the code location.',
      ].join('\n')
    case 'dependency': {
      const { target, typicalMs, share, usualMs, sampleSize } = item
      return [
        `A typical request waits ${ms(typicalMs)} for ${target}, which is ${percent(share)} of the whole request, measured on ${count(sampleSize, 'request')}.`,
        usualMs === null
          ? 'It has been this slow for as long as there is data.'
          : `It normally waits ${ms(usualMs)}. ${changeOf(usualMs, typicalMs, ms(Math.abs(typicalMs - usualMs)), false)}`,
      ].join(' ')
    }
  }
}

export type Subject = Pick<Issue, 'kind' | 'title' | 'evidence'>

export const factsOf = ({ kind, title, evidence }: Subject): Facts => ({
  headline: kind === 'error' ? withoutValues(title) : title,
  evidence: evidence.map((item) => ({ id: item.id, fact: factOf(item, evidence) })),
})
