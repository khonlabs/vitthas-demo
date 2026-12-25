import type { CurrentUser, OrganizationRole } from '@vitthas/contracts'
import { Elysia } from 'elysia'
import type { Context } from './context'
import { AdminOnlyError, NotFoundError, OwnerOnlyError } from './errors'
import { memberOf, projectFor } from './queries/access'

export const problemOfSignIn = { detail: 'เข้าสู่ระบบก่อนใช้งานส่วนนี้' } as const

export async function currentUser(
  { auth }: Pick<Context, 'auth'>,
  headers: Headers,
): Promise<CurrentUser | null> {
  const session = await auth.api.getSession({ headers })
  if (!session) return null
  const { id, name, email, isAdmin } = session.user
  return { id, name, email, isAdmin }
}

/** เงื่อนไขก่อนเข้า handler ประกาศไว้ที่ route เช่น `{ project: true }` handler จึงได้ค่าที่ตรวจแล้วเสมอ */
export const guards = ({ auth, postgres }: Context) =>
  new Elysia({ name: 'guards' }).macro({
    /** ต้องเข้าสู่ระบบ */
    user: {
      async derive({ request, status }) {
        const user = await currentUser({ auth }, request.headers)
        return user ? { user } : status(401, problemOfSignIn)
      },
    },
    /** ต้องเป็นผู้ดูแลระบบ ใช้กับการตั้งค่าที่ทุกองค์กรใช้ร่วมกัน */
    admin: {
      async derive({ request, status }) {
        const user = await currentUser({ auth }, request.headers)
        if (!user) return status(401, problemOfSignIn)
        if (!user.isAdmin) throw new AdminOnlyError()
        return { user }
      },
    },
    /** `:organization` ต้องเป็นองค์กรที่ผู้ใช้เป็นสมาชิก `'owner'` ให้เฉพาะเจ้าขององค์กร */
    organization: (needed: OrganizationRole) => ({
      async derive({ request, params, status }) {
        const user = await currentUser({ auth }, request.headers)
        if (!user) return status(401, problemOfSignIn)
        const { organization: id } = params as { organization: string }
        const membership = await memberOf(postgres, user.id, id)
        if (!membership) throw new NotFoundError()
        if (needed === 'owner' && membership.role !== 'owner') throw new OwnerOnlyError()
        return { user, organizationId: membership.organizationId, role: membership.role }
      },
    }),
    /** `:project` ต้องเป็น slug ของโปรเจกต์ในองค์กรที่ผู้ใช้เป็นสมาชิก คนนอกได้คำตอบเดียวกับโปรเจกต์ที่ไม่มีอยู่ */
    project: {
      async derive({ request, params, status }) {
        const user = await currentUser({ auth }, request.headers)
        if (!user) return status(401, problemOfSignIn)
        const found = await projectFor(postgres, user.id, (params as { project: string }).project)
        if (!found) throw new NotFoundError()
        return { user, ...found }
      },
    },
  })
