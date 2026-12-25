import {
  InvitationSchema,
  InviteInputSchema,
  MemberSchema,
  OneTimeLinkSchema,
  UpdateMemberInputSchema,
} from '@vitthas/contracts'
import { Elysia } from 'elysia'
import { z } from 'zod'
import type { Context } from '../context'
import { guards } from '../guards'
import {
  invite,
  listInvitations,
  listMembers,
  removeMember,
  revokeInvitation,
  setMemberRole,
} from '../queries/members'
import { createPasswordReset } from '../queries/password-reset'

const MemberParamsSchema = z.object({ member: z.uuid() })

/** คนที่ใช้ระบบนี้ได้ ทุกคนเห็นรายชื่อ แต่เจ้าของเท่านั้นที่แก้ได้ */
export const members = (context: Context) => {
  const { postgres } = context
  return new Elysia({ name: 'members', prefix: '/members' })
    .use(guards(context))
    .get('/', { user: true, response: z.array(MemberSchema) }, () => listMembers(postgres))
    .patch(
      '/:member',
      { owner: true, params: MemberParamsSchema, body: UpdateMemberInputSchema },
      async ({ params, body, status }) => {
        await setMemberRole(postgres, params.member, body.role)
        return status(204)
      },
    )
    .delete('/:member', { owner: true, params: MemberParamsSchema }, async ({ params, status }) => {
      await removeMember(postgres, params.member)
      return status(204)
    })
    .post(
      '/:member/password-reset',
      { owner: true, params: MemberParamsSchema, response: OneTimeLinkSchema },
      ({ params }) => createPasswordReset(context, { id: params.member }),
    )
    .get('/invitations', { owner: true, response: z.array(InvitationSchema) }, () =>
      listInvitations(postgres),
    )
    .post(
      '/invitations',
      { owner: true, body: InviteInputSchema, response: OneTimeLinkSchema },
      ({ body, user }) => invite(postgres, body, user.id),
    )
    .delete(
      '/invitations/:invitation',
      { owner: true, params: z.object({ invitation: z.uuid() }) },
      async ({ params, status }) => {
        await revokeInvitation(postgres, params.invitation)
        return status(204)
      },
    )
}
