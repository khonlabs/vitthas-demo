import type { AlertChannel, AlertNotice, SmtpSettings } from '@vitthas/contracts'
import { createTransport } from 'nodemailer'
import { composeMessage, toHtml, toText, toWebhook } from './message'

/** นานพอให้ปลายทางที่เพิ่งตื่นตอบทัน และสั้นกว่าเวลาที่ Docker รอให้ worker ปิด */
export const SEND_TIMEOUT_MS = 15_000

/** ส่งไม่สำเร็จ `message` แสดงให้ผู้ใช้เห็นตรง ๆ จึงต้องบอกว่าแก้ที่ไหน */
export class DeliveryError extends Error {
  override name = 'DeliveryError'
}

/** ข้อความของข้อผิดพลาดมาจากแอป จึงต้องไม่กลายเป็นการเรียกทุกคนในห้อง */
const toSlack = (text: string) => ({
  text: text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
})
const toDiscord = (text: string) => ({ content: text.slice(0, 2000), allowed_mentions: { parse: [] } })

/** ห้องแชตเหล่านี้รับเฉพาะรูปแบบของตัวเอง ที่อื่นได้ JSON เต็มตาม `AlertWebhookSchema` */
const CHATS: Record<string, (text: string) => unknown> = {
  'hooks.slack.com': toSlack,
  'chat.googleapis.com': (text) => ({ text }),
  'discord.com': toDiscord,
  'discordapp.com': toDiscord,
}

/** `id` เดิมทุกครั้งที่ลองใหม่ ปลายทางจึงรู้ได้ว่าเป็นข้อความเดียวกัน */
async function sendWebhook(url: string, id: string, body: unknown) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': 'Vitthas', 'webhook-id': id },
    body: JSON.stringify(body),
    redirect: 'manual',
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  }).catch((cause: Error) => {
    throw new DeliveryError(
      cause.name === 'TimeoutError'
        ? `ปลายทางไม่ตอบภายใน ${SEND_TIMEOUT_MS / 1000} วินาที`
        : 'ต่อปลายทางไม่ได้ ตรวจ URL และเครือข่าย',
      { cause },
    )
  })
  await response.body?.cancel()
  if (response.status >= 300 && response.status < 400)
    throw new DeliveryError('ปลายทางส่งต่อไปที่อยู่อื่น ให้ใช้ URL สุดท้ายแทน')
  // ไม่แสดงเนื้อหาที่ตอบมา เพราะ URL อาจชี้ไปบริการภายในที่ผู้ใช้ไม่ควรอ่านได้
  if (!response.ok) throw new DeliveryError(`ปลายทางตอบ HTTP ${response.status}`)
}

type Email = { to: string; id: string; subject: string; text: string; html: string }

type SmtpFailure = { code?: string; originalCode?: string; response?: string }

const SMTP_ERRORS: Record<string, string> = {
  EAUTH: 'เซิร์ฟเวอร์อีเมลไม่รับชื่อผู้ใช้หรือรหัสผ่าน',
  EDNS: 'ไม่พบเซิร์ฟเวอร์อีเมล ตรวจที่อยู่อีกครั้ง',
  ECONNECTION: 'ต่อเซิร์ฟเวอร์อีเมลไม่ได้ ตรวจที่อยู่และ port',
  ESOCKET: 'ต่อเซิร์ฟเวอร์อีเมลไม่ได้ ตรวจที่อยู่และ port',
  ETIMEDOUT: 'เซิร์ฟเวอร์อีเมลไม่ตอบ ตรวจที่อยู่และ port',
  ETLS: 'เซิร์ฟเวอร์อีเมลเข้ารหัสการเชื่อมต่อไม่ได้ จึงไม่ส่งรหัสผ่านให้',
  EENVELOPE: 'เซิร์ฟเวอร์อีเมลไม่รับที่อยู่ผู้ส่งหรือผู้รับ',
}

function explainSmtp({ code = '', originalCode = '', response }: SmtpFailure) {
  if (/CERT|SIGNATURE|ISSUER/.test(originalCode)) return `ใบรับรองของเซิร์ฟเวอร์อีเมลเชื่อถือไม่ได้ (${originalCode})`
  const reason = SMTP_ERRORS[code] ?? 'เซิร์ฟเวอร์อีเมลไม่รับข้อความ'
  return response ? `${reason} (${response})` : reason
}

export async function sendEmail(smtp: SmtpSettings, { to, id, ...content }: Email) {
  const { host, port, username, password, from } = smtp
  const secure = port === 465
  const transport = createTransport({
    host,
    port,
    secure,
    // มีรหัสผ่านแล้วต้องเข้ารหัสกับเซิร์ฟเวอร์ตัวจริงเสมอ ส่วน relay ภายในที่ไม่ใช้รหัสผ่านมักมีแค่ใบรับรองที่เซ็นเอง
    requireTLS: !secure && !!username,
    tls: { rejectUnauthorized: secure || !!username },
    auth: username ? { user: username, pass: password } : undefined,
    dnsTimeout: SEND_TIMEOUT_MS,
    connectionTimeout: SEND_TIMEOUT_MS,
    greetingTimeout: SEND_TIMEOUT_MS,
    socketTimeout: SEND_TIMEOUT_MS,
  })
  try {
    await transport.sendMail({
      ...content,
      from: { name: 'Vitthas', address: from },
      to,
      messageId: `<${id}@${from.split('@').at(-1)}>`,
    })
  } catch (cause) {
    throw new DeliveryError(explainSmtp(cause as SmtpFailure), { cause })
  } finally {
    transport.close()
  }
}

type Recipient = { channel: AlertChannel; target: string }
type Sender = { smtp: SmtpSettings | null; publicUrl: string | undefined }

/** ส่งหนึ่งข้อความไปยังปลายทางของกฎ ล้มเหลวเมื่อไรจะ throw `DeliveryError` */
export async function sendAlert(
  { channel, target }: Recipient,
  id: string,
  notice: AlertNotice,
  { smtp, publicUrl }: Sender,
) {
  const message = composeMessage(notice, publicUrl)
  if (channel === 'webhook') {
    const chat = CHATS[new URL(target).hostname]
    return sendWebhook(target, id, chat ? chat(toText(message)) : toWebhook(notice, message))
  }
  if (!smtp) throw new DeliveryError('ระบบนี้ยังส่งอีเมลไม่ได้ เจ้าของต้องตั้งค่าอีเมลในหน้าตั้งค่าก่อน')
  return sendEmail(smtp, {
    to: target,
    id,
    subject: `[${notice.project.name}] ${message.title}`,
    text: toText(message),
    html: toHtml(message),
  })
}
