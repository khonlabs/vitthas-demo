import { createFileRoute, redirect } from '@tanstack/react-router'
import { z } from 'zod'
import { LoginPage } from '~/features/account/login-page'
import { queries } from '~/lib/queries'

/** รับเฉพาะหน้าในเว็บนี้ ลิงก์ที่ส่งต่อกันมาจึงพาผู้ใช้ไปเว็บอื่นหลังเข้าสู่ระบบไม่ได้ */
const InternalPathSchema = z.string().regex(/^\/(?![/\\])/)

export const Route = createFileRoute('/_focus/login')({
  validateSearch: z.object({ next: InternalPathSchema.optional().catch(undefined) }),
  beforeLoad: async ({ context, search }) => {
    const { needsSetup, user } = await context.queryClient.ensureQueryData(queries.session())
    if (needsSetup) throw redirect({ to: '/setup' })
    if (user) throw redirect({ href: search.next ?? '/' })
  },
  head: () => ({ meta: [{ title: 'เข้าสู่ระบบ | Vitthas' }] }),
  component: LoginPage,
})
