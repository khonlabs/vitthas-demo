import {
  AcceptInvitationInputSchema,
  ChangePasswordInputSchema,
  InvitationPreviewSchema,
  NewAccountInputSchema,
  PasswordResetSchema,
  ProfileInputSchema,
  ResetPasswordInputSchema,
  SessionSchema,
} from '@vitthas/contracts'
import { Elysia } from 'elysia'
import type { Context } from '../context'
import { LinkExpiredError, WrongPasswordError } from '../errors'
import { currentUser, guards } from '../guards'
import { createOwner, hasOwner, updateProfile } from '../queries/accounts'
import { acceptInvitation, previewInvitation } from '../queries/members'
import { passwordResetOf } from '../queries/password-reset'

/** เข้าสู่ระบบ สร้างบัญชี และแก้บัญชีของตัวเอง */
export const account = (context: Context) => {
  const { postgres, auth } = context
  /** เข้าสู่ระบบให้เลย ผู้ใช้ไม่ต้องพิมพ์รหัสผ่านที่เพิ่งตั้งซ้ำ */
  const signIn = ({ headers }: Request, body: { email: string; password: string }) =>
    auth.api.signInEmail({ body, headers, asResponse: true })

  return new Elysia({ name: 'account' })
    .use(guards(context))
    .all('/auth/*', { parse: 'none', detail: { hide: true } }, ({ request }) => auth.handler(request))
    .get('/session', { response: SessionSchema }, async ({ request }) => {
      const user = await currentUser(context, request.headers)
      return { user, needsOwner: !user && !(await hasOwner(postgres)) }
    })
    .post('/setup', { body: NewAccountInputSchema }, async ({ request, body }) => {
      await createOwner(postgres, body)
      return signIn(request, body)
    })
    .get('/invitations/:token', { response: InvitationPreviewSchema }, ({ params }) =>
      previewInvitation(postgres, params.token),
    )
    .post(
      '/invitations/:token/accept',
      { body: AcceptInvitationInputSchema },
      async ({ request, params, body }) => {
        const email = await acceptInvitation(postgres, params.token, body)
        return signIn(request, { email, password: body.password })
      },
    )
    .get('/password-resets/:token', { response: PasswordResetSchema }, ({ params }) =>
      passwordResetOf(context, params.token),
    )
    .post(
      '/password-resets/:token',
      { body: ResetPasswordInputSchema },
      async ({ request, params: { token }, body: { password } }) => {
        const { email } = await passwordResetOf(context, token)
        const reset = await auth.api.resetPassword({
          body: { token, newPassword: password },
          asResponse: true,
        })
        // คนอื่นใช้ลิงก์เดียวกันไปก่อนในเสี้ยววินาทีที่แล้ว
        if (!reset.ok) throw new LinkExpiredError()
        return signIn(request, { email, password })
      },
    )
    .patch('/account', { user: true, body: ProfileInputSchema }, async ({ user, body, status }) => {
      await updateProfile(postgres, user.id, body)
      return status(204)
    })
    .post('/account/password', { user: true, body: ChangePasswordInputSchema }, async ({ request, body }) => {
      // เครื่องอื่นที่เข้าสู่ระบบค้างไว้ต้องใช้รหัสผ่านใหม่ เครื่องนี้ได้ session ใหม่ในคำตอบ
      const response = await auth.api.changePassword({
        body: { ...body, revokeOtherSessions: true },
        headers: request.headers,
        asResponse: true,
      })
      if (!response.ok) throw new WrongPasswordError()
      return response
    })
}
