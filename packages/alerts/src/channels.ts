import type { AlertChannel, AlertNotice, SmtpSettings } from '@vitthas/contracts'
import { createTransport } from 'nodemailer'
import { type AlertMessage, composeMessage, toHtml, toText, toWebhook } from './message'

/** Long enough for a receiver that just woke up, and shorter than Docker waits for the worker to stop */
export const SEND_TIMEOUT_MS = 15_000

/** Delivery failed. Users see `message` as is, so it has to say where to fix it. */
export class DeliveryError extends Error {
  override name = 'DeliveryError'
}

/** Error text comes from the app, so it must never turn into a mention of everyone in the room */
const toSlack = (text: string) => ({
  text: text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
})
const toDiscord = (text: string) => ({ content: text.slice(0, 2000), allowed_mentions: { parse: [] } })

/** These chat services accept only their own format. Everything else gets the full `AlertWebhookSchema` JSON. */
const CHATS: Record<string, (text: string) => unknown> = {
  'hooks.slack.com': toSlack,
  'chat.googleapis.com': (text) => ({ text }),
  'discord.com': toDiscord,
  'discordapp.com': toDiscord,
}

/** `id` stays the same on every retry, so the receiver knows it is the same message */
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
        ? `The receiver did not answer within ${SEND_TIMEOUT_MS / 1000} seconds`
        : "Couldn't reach the destination. Check the URL and the network.",
      { cause },
    )
  })
  await response.body?.cancel()
  if (response.status >= 300 && response.status < 400)
    throw new DeliveryError('The receiver redirects to another address. Use the final URL instead.')
  // The response body is not shown, because the URL may point to an internal service the user should not read
  if (!response.ok) throw new DeliveryError(`The destination answered HTTP ${response.status}`)
}

type Email = { to: string; id: string; subject: string; text: string; html: string }

type SmtpFailure = { code?: string; originalCode?: string; response?: string }

const SMTP_ERRORS: Record<string, string> = {
  EAUTH: 'The email server rejected the username or password.',
  EDNS: "Can't find the email server. Check the address.",
  ECONNECTION: "Couldn't reach the email server. Check the address and port.",
  ESOCKET: "Couldn't reach the email server. Check the address and port.",
  ETIMEDOUT: 'The email server did not answer. Check the address and port.',
  ETLS: 'The email server cannot encrypt the connection, so the password was not sent.',
  EENVELOPE: 'The email server rejected the sender or recipient address.',
}

function explainSmtp({ code = '', originalCode = '', response }: SmtpFailure) {
  if (/CERT|SIGNATURE|ISSUER/.test(originalCode))
    return `The email server's certificate can't be trusted (${originalCode}).`
  const reason = SMTP_ERRORS[code] ?? 'The email server rejected the message.'
  return response ? `${reason} (${response})` : reason
}

export async function sendEmail(smtp: SmtpSettings, { to, id, ...content }: Email) {
  const { host, port, username, password, from } = smtp
  const secure = port === 465
  const transport = createTransport({
    host,
    port,
    secure,
    // With a password, always encrypt and verify the server. Internal relays without a password often have a self-signed certificate.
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

type Delivery = {
  target: string
  id: string
  notice: AlertNotice
  message: AlertMessage
  smtp: SmtpSettings | null
}

/** A new channel needs an entry here, or the type check fails */
const CHANNELS: Record<AlertChannel, (delivery: Delivery) => Promise<void>> = {
  async webhook({ target, id, notice, message }) {
    const chat = CHATS[new URL(target).hostname]
    await sendWebhook(target, id, chat ? chat(toText(message)) : toWebhook(notice, message))
  },
  async email({ target, id, notice, message, smtp }) {
    if (!smtp)
      throw new DeliveryError(
        "This system can't send email yet. The admin has to set up email in the settings first.",
      )
    await sendEmail(smtp, {
      to: target,
      id,
      subject: `[${notice.project.name}] ${message.title}`,
      text: toText(message),
      html: toHtml(message),
    })
  },
}

type Recipient = { channel: AlertChannel; target: string }
type Sender = { smtp: SmtpSettings | null; publicUrl: string | undefined }

/** Sends one message to the receiver of a rule. Throws `DeliveryError` when it fails. */
export const sendAlert = (
  { channel, target }: Recipient,
  id: string,
  notice: AlertNotice,
  { smtp, publicUrl }: Sender,
) => CHANNELS[channel]({ target, id, notice, message: composeMessage(notice, publicUrl), smtp })
