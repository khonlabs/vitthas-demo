import { connectContext } from './server/context'
import { NotFoundError } from './server/errors'
import { createPasswordReset } from './server/queries/password-reset'

/*
 * ทางเข้าสุดท้ายเมื่อเจ้าของลืมรหัสผ่าน ต้องเข้าถึงเครื่องที่ติดตั้งได้จึงรันได้
 *
 *   docker compose exec web bun apps/web/dist/reset-password.js you@example.com
 */

const email = process.argv[2]?.toLowerCase()
if (!email) {
  console.error('ใส่อีเมลของบัญชีต่อท้ายคำสั่ง')
  process.exit(1)
}

const context = await connectContext()
try {
  const { token } = await createPasswordReset(context, { email })
  const address = context.publicUrl ?? `http://localhost:${process.env.WEB_PORT || 3000}`
  console.log(`เปิดลิงก์นี้เพื่อตั้งรหัสผ่านใหม่ ใช้ได้ครั้งเดียวใน 24 ชั่วโมง\n${new URL(`/reset-password/${token}`, address)}`)
} catch (error) {
  if (!(error instanceof NotFoundError)) throw error
  console.error(`ไม่มีบัญชีที่ใช้อีเมล ${email}`)
  process.exitCode = 1
} finally {
  await Promise.all([context.postgres.close(), context.clickhouse.close()])
}
