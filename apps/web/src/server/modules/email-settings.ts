import { sendEmail } from '@vitthas/alerts'
import { EmailSettingsSchema, SmtpSetting, type SmtpSettings, SmtpSettingsSchema } from '@vitthas/contracts'
import { Elysia } from 'elysia'
import { z } from 'zod'
import type { Context } from '../context'
import { SmtpPasswordRequiredError } from '../errors'
import { guards } from '../guards'
import { confirmDelivery } from '../test-message'

/** The mail server for the whole installation. The password is never sent back to the page. */
export const emailSettings = (context: Context) => {
  const { settings } = context

  async function withPassword(input: SmtpSettings): Promise<SmtpSettings> {
    if (!input.username) return { ...input, password: '' }
    if (input.password) return input
    const saved = await settings.read(SmtpSetting)
    if (!saved?.password || saved.host !== input.host || saved.username !== input.username)
      throw new SmtpPasswordRequiredError()
    return { ...input, password: saved.password }
  }

  return new Elysia({ name: 'email-settings', prefix: '/settings/email' })
    .use(guards(context))
    .get('/', { admin: true, response: z.object({ saved: EmailSettingsSchema.nullable() }) }, async () => {
      const smtp = await settings.read(SmtpSetting)
      if (!smtp) return { saved: null }
      const { password, ...visible } = smtp
      return { saved: { ...visible, hasPassword: password !== '' } }
    })
    .put('/', { admin: true, body: SmtpSettingsSchema }, async ({ body, status }) => {
      await settings.save(SmtpSetting, await withPassword(body))
      return status(204)
    })
    .delete('/', { admin: true }, async ({ status }) => {
      await settings.remove(SmtpSetting)
      return status(204)
    })
    .post('/test', { admin: true, body: SmtpSettingsSchema }, async ({ user, body, status }) => {
      const smtp = await withPassword(body)
      const text = 'If you received this message, Vitthas can now send alerts by email.'
      await confirmDelivery(
        context,
        sendEmail(smtp, {
          to: user.email,
          id: crypto.randomUUID(),
          subject: 'Test email from Vitthas',
          text,
          html: `<p>${text}</p>`,
        }),
      )
      return status(204)
    })
}
