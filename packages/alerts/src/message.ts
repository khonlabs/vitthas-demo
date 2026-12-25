import type { AlertNotice, AlertWebhook } from '@vitthas/contracts'
import { dateTime, describeCondition, describeLimit, formatAlertValue, time } from '@vitthas/core'

export type AlertMessage = { title: string; lines: string[]; url: string | null }

const ERRORS_SHOWN = 5
const TITLE_MAX = 200

/** ตัดกลาง emoji แล้วได้ข้อความที่ปลายทางบางแห่งไม่รับ */
const cut = (text: string) =>
  text.length > TITLE_MAX ? `${text.slice(0, TITLE_MAX).toWellFormed()}…` : text

/** หน้าเว็บอ่านค่าใน URL แบบ JSON ก่อน รหัสที่บังเอิญเป็นตัวเลขล้วนจึงต้องใส่เครื่องหมายคำพูด */
function searchValue(value: string) {
  try {
    JSON.parse(value)
    return JSON.stringify(value)
  } catch {
    return value
  }
}

/** หน้าที่ควรเปิดดูก่อนเมื่อได้รับข้อความ */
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
      ? `พบข้อผิดพลาดใหม่ ${errors.length} ชนิด`
      : `พบข้อผิดพลาดใหม่เพิ่มอีก ${errors.length} ชนิด`
  return event === 'firing' ? describeLimit(rule) : 'กลับมาปกติแล้ว'
}

function detailsOf({ event, rule, incident: { start, end, peak }, deploys, errors }: AlertNotice) {
  if (rule.metric === 'newError') {
    const rest = errors.length - ERRORS_SHOWN
    return [
      ...errors.slice(0, ERRORS_SHOWN).map(({ title }) => `• ${cut(title)}`),
      ...(rest > 0 ? [`และอีก ${rest} ชนิด`] : []),
    ]
  }
  const highest = `สูงสุด ${formatAlertValue(rule.metric, peak)}`
  const period = end === null ? `ตั้งแต่ ${dateTime(start)}` : `ตั้งแต่ ${dateTime(start)} ถึง ${dateTime(end)}`
  if (event === 'recovered') return [`เกินเกณฑ์${period} น. ${highest}`]
  return [
    `${describeCondition(rule)} ${period} น. ${highest}`,
    ...(end === null ? [] : ['ตอนนี้กลับมาปกติแล้ว']),
    ...deploys.map(
      ({ service, version, ts }) => `ก่อนหน้านั้นมี deploy ${service} ${version} เวลา ${time(ts)} น.`,
    ),
  ]
}

/** ข้อความเดียวกันทุกช่องทาง บรรทัดแรกต้องรู้เรื่องได้จากการแจ้งเตือนบนมือถือ */
export const composeMessage = (notice: AlertNotice, publicUrl: string | undefined): AlertMessage => ({
  title: `${notice.test ? 'ทดสอบ: ' : ''}${notice.rule.name}: ${headlineOf(notice)}`,
  lines: [`${notice.project.name}, ${notice.rule.route ?? 'ทุก route'}`, ...detailsOf(notice)],
  url: publicUrl ? urlOf(notice, publicUrl) : null,
})

export const toText = ({ title, lines, url }: AlertMessage) =>
  [title, ...lines, ...(url ? [url] : [])].join('\n')

const escapeHtml = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

export function toHtml({ title, lines, url }: AlertMessage) {
  const paragraphs = lines.map((line) => `<p style="margin:0 0 8px">${escapeHtml(line)}</p>`).join('')
  const link = url
    ? `<p style="margin:20px 0 0"><a href="${escapeHtml(url)}" style="color:#1d4ed8">เปิดดูใน Vitthas</a></p>`
    : ''
  return `<!doctype html><html lang="th"><body style="margin:0;padding:24px;font-family:sans-serif;font-size:15px;line-height:1.6;color:#111"><h1 style="margin:0 0 12px;font-size:18px;line-height:1.4">${escapeHtml(title)}</h1>${paragraphs}${link}</body></html>`
}

export const toWebhook = (notice: AlertNotice, message: AlertMessage): AlertWebhook => ({
  text: toText(message),
  url: message.url,
  ...notice,
})
