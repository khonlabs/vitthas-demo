import type { CurrentUser } from '@vitthas/contracts'
import { Elysia } from 'elysia'
import type { Context } from './context'
import { NotFoundError, OwnerOnlyError } from './errors'

export const problemOfSignIn = { detail: 'เข้าสู่ระบบก่อนใช้งานส่วนนี้' } as const

export async function currentUser(
  { auth }: Pick<Context, 'auth'>,
  headers: Headers,
): Promise<CurrentUser | null> {
  const session = await auth.api.getSession({ headers })
  if (!session) return null
  const { id, name, email, role } = session.user
  return { id, name, email, role: role === 'owner' ? 'owner' : 'member' }
}

/** เงื่อนไขก่อนเข้า handler ประกาศไว้ที่ route เช่น `{ user: true }` handler จึงได้ค่าที่ตรวจแล้วเสมอ */
export const guards = ({ auth, postgres }: Context) =>
  new Elysia({ name: 'guards' }).macro({
    /** ต้องเข้าสู่ระบบ */
    user: {
      async derive({ request, status }) {
        const user = await currentUser({ auth }, request.headers)
        return user ? { user } : status(401, problemOfSignIn)
      },
    },
    /** ต้องเป็นเจ้าของระบบ ใช้กับสมาชิกและการตั้งค่าของทั้งระบบ */
    owner: {
      async derive({ request, status }) {
        const user = await currentUser({ auth }, request.headers)
        if (!user) return status(401, problemOfSignIn)
        if (user.role !== 'owner') throw new OwnerOnlyError()
        return { user }
      },
    },
    /** ต้องเข้าสู่ระบบ และ `:project` ต้องเป็น slug ที่มีอยู่จริง */
    project: {
      user: true,
      async derive({ params }) {
        const slug = (params as { project: string }).project
        const project = await postgres.query.project.findFirst({ where: { slug } })
        if (!project) throw new NotFoundError()
        return { project }
      },
    },
  })
