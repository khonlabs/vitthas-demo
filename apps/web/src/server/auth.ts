import { drizzleAdapter } from '@better-auth/drizzle-adapter/relations-v2'
import { type Database, schema } from '@vitthas/postgres'
import { betterAuth } from 'better-auth'

type AuthOptions = { secret: string; publicUrl?: string }

/**
 * ไม่ได้กำหนด PUBLIC_URL ก็ใช้ได้จากทุกที่อยู่ที่เปิดถึงเครื่องนี้ เช่น localhost หรือ IP ในวงแลน
 * คำขอจากเว็บอื่นมี Origin ไม่ตรงกับ Host จึงยังถูกปฏิเสธ
 */
const sameHost = (request?: Request) => {
  const host = request?.headers.get('host')
  return host ? [`http://${host}`, `https://${host}`] : []
}

export const createAuth = (db: Database, { secret, publicUrl }: AuthOptions) =>
  betterAuth({
    secret,
    baseURL: publicUrl,
    basePath: '/api/auth',
    trustedOrigins: sameHost,
    database: drizzleAdapter(db, { provider: 'pg', schema }),
    // บัญชีเกิดได้สองทางคือเจ้าของตอนติดตั้ง และลิงก์เชิญ
    emailAndPassword: { enabled: true, disableSignUp: true },
    user: { additionalFields: { role: { type: 'string', input: false, defaultValue: 'member' } } },
    advanced: {
      database: { generateId: false },
      // ค่าเริ่มต้นปิดการตรวจ Origin ตอนรันเทสต์ ระบุไว้เพื่อให้เทสต์พิสูจน์ของจริง
      disableOriginCheck: false,
      // browser ไม่ส่ง cookie แบบ Secure ผ่าน HTTP ซึ่งเป็นวิธีเปิดใช้ครั้งแรกในวงแลน
      useSecureCookies: publicUrl?.startsWith('https://') ?? false,
    },
    // คำเตือนเรื่อง base URL และ IP เป็นค่าที่ตั้งใจไว้ข้างบน
    logger: { level: 'error' },
    rateLimit: {
      // ไม่มี proxy ข้างหน้าก็ไม่รู้ IP จริง ทุกคนจึงใช้โควตาเดียวกัน ค่านี้พอสำหรับทีมแต่ช้าเกินไปสำหรับการไล่เดา
      customRules: { '/sign-in/email': { window: 60, max: 20 } },
    },
    telemetry: { enabled: false },
  })
export type Auth = ReturnType<typeof createAuth>
