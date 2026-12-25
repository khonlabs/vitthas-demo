import type { AlertNotice, AlertWebhook } from '@vitthas/contracts'
import { clockIn, count, describeCondition, describeLimit, formatAlertValue } from '@vitthas/core'

export type AlertMessage = { title: string; lines: string[]; url: string | null }

/** One message reaches people in several places, so it uses the zone of the server (`TZ`) and names it */
const { dateTime, time, zone } = clockIn()

const ERRORS_SHOWN = 5
const TITLE_MAX = 200

/** Cutting through an emoji makes text that some receivers reject */
const cut = (text: string) => (text.length > TITLE_MAX ? `${text.slice(0, TITLE_MAX).toWellFormed()}…` : text)

/** The web app reads URL values as JSON first, so an id that happens to be all digits needs quotes */
function searchValue(value: string) {
  try {
    JSON.parse(value)
    return JSON.stringify(value)
  } catch {
    return value
  }
}

/** The page to open first after getting the message */
function pageOf({ rule: { metric, routeId }, errors }: AlertNotice): [string, Record<string, string>] {
  if (metric === 'newError') {
    const [only] = errors
    return [only && errors.length === 1 ? `/errors/${only.fingerprint}` : '/errors', {}]
  }
  if (metric === 'errorRate') return ['/requests', { status: 'error', ...(routeId && { route: routeId }) }]
  return routeId ? [`/routes/${routeId}`, {}] : ['/routes', { sort: 'p95' }]
}

function urlOf(notice: AlertNotice, publicUrl: string) {
  const [path, search] = pageOf(notice)
  const url = new URL(path, publicUrl)
  for (const [key, value] of Object.entries({ project: notice.project.slug, ...search }))
    url.searchParams.set(key, searchValue(value))
  return url.href
}

function headlineOf({ event, rule, errors }: AlertNotice) {
  if (rule.metric === 'newError')
    return event === 'firing'
      ? count(errors.length, 'new error')
      : `${errors.length} more ${errors.length === 1 ? 'new error' : 'new errors'}`
  return event === 'firing' ? describeLimit(rule) : 'back to normal'
}

function detailsOf({ event, rule, incident: { start, end, peak }, deploys, errors }: AlertNotice) {
  if (rule.metric === 'newError') {
    const rest = errors.length - ERRORS_SHOWN
    return [
      ...errors.slice(0, ERRORS_SHOWN).map(({ title }) => `• ${cut(title)}`),
      ...(rest > 0 ? [`and ${rest} more`] : []),
    ]
  }
  const highest = `Highest ${formatAlertValue(rule.metric, peak)}.`
  const period =
    end === null
      ? `since ${dateTime(start)} ${zone(start)}`
      : `from ${dateTime(start)} to ${dateTime(end)} ${zone(end)}`
  if (event === 'recovered') return [`Above the limit ${period}. ${highest}`]
  return [
    `${describeCondition(rule)}, ${period}. ${highest}`,
    ...(end === null ? [] : ['It is back to normal now.']),
    ...deploys.map(
      ({ service, version, ts }) => `${service} ${version} was deployed before that, at ${time(ts)}.`,
    ),
  ]
}

/** The same text on every channel. The first line has to make sense in a phone notification. */
export const composeMessage = (notice: AlertNotice, publicUrl: string | undefined): AlertMessage => ({
  title: `${notice.test ? 'Test: ' : ''}${notice.rule.name}: ${headlineOf(notice)}`,
  lines: [`${notice.project.name}, ${notice.rule.route ?? 'all routes'}`, ...detailsOf(notice)],
  url: publicUrl ? urlOf(notice, publicUrl) : null,
})

export const toText = ({ title, lines, url }: AlertMessage) =>
  [title, ...lines, ...(url ? [url] : [])].join('\n')

const escapeHtml = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

export function toHtml({ title, lines, url }: AlertMessage) {
  const paragraphs = lines.map((line) => `<p style="margin:0 0 8px">${escapeHtml(line)}</p>`).join('')
  const link = url
    ? `<p style="margin:20px 0 0"><a href="${escapeHtml(url)}" style="color:#1d4ed8">Open in Vitthas</a></p>`
    : ''
  return `<!doctype html><html lang="en"><body style="margin:0;padding:24px;font-family:sans-serif;font-size:15px;line-height:1.6;color:#111"><h1 style="margin:0 0 12px;font-size:18px;line-height:1.4">${escapeHtml(title)}</h1>${paragraphs}${link}</body></html>`
}

export const toWebhook = (notice: AlertNotice, message: AlertMessage): AlertWebhook => ({
  text: toText(message),
  url: message.url,
  ...notice,
})
