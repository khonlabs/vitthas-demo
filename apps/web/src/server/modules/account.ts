import { NewAccountInputSchema, SessionSchema } from '@vitthas/contracts'
import { Elysia } from 'elysia'
import type { Context } from '../context'
import { currentUser } from '../guards'
import { createOwner, hasOwner } from '../queries/owner'

export const account = (context: Context) =>
  new Elysia({ name: 'account' })
    .all('/auth/*', { parse: 'none', detail: { hide: true } }, ({ request }) => context.auth.handler(request))
    .get('/session', { response: SessionSchema }, async ({ request }) => {
      const user = await currentUser(context, request.headers)
      return { user, needsOwner: !user && !(await hasOwner(context.postgres)) }
    })
    .post('/setup', { body: NewAccountInputSchema }, async ({ request, body }) => {
      await createOwner(context.postgres, body)
      // เข้าสู่ระบบให้เลย ผู้ใช้ไม่ต้องพิมพ์รหัสผ่านที่เพิ่งตั้งซ้ำ
      return context.auth.api.signInEmail({
        body: { email: body.email, password: body.password },
        headers: request.headers,
        asResponse: true,
      })
    })
