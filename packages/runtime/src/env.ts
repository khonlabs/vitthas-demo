import { z } from 'zod'

/**
 * ค่าตั้งต้นใช้กับฐานข้อมูลใน compose.dev.yml เครื่องของนักพัฒนาจึงรันได้โดยไม่ต้องมีไฟล์ .env
 * ส่วนการใช้งานจริง docker-compose.yml กำหนดให้ครบแล้ว
 */
const EnvSchema = z.object({
  DATABASE_URL: z.url().default('postgres://vitthas:vitthas@localhost:5432/vitthas'),
  CLICKHOUSE_URL: z.url().default('http://localhost:8123'),
  CLICKHOUSE_USER: z.string().default('vitthas'),
  CLICKHOUSE_PASSWORD: z.string().default('vitthas'),
  CLICKHOUSE_DB: z.string().default('vitthas'),
  /** ที่อยู่ที่ผู้ใช้เปิดหน้าเว็บ จำเป็นเมื่ออยู่หลัง HTTPS และใช้ใส่ลิงก์ในข้อความแจ้งเตือน */
  PUBLIC_URL: z.url().optional(),
  /** กำหนดเองได้ ถ้าไม่กำหนด `migrate` จะสุ่มไว้ใน SECRET_FILE */
  VITTHAS_SECRET: z.string().min(32).optional(),
  SECRET_FILE: z.string().default('/data/secret'),
  RETENTION_DAYS: z.coerce.number().int().min(1).default(30),
  METRIC_RETENTION_DAYS: z.coerce.number().int().min(1).default(90),
})
export type Env = z.infer<typeof EnvSchema>

/** ตัวแปรที่ตั้งเป็นค่าว่างใน docker-compose.yml ถือว่าไม่ได้ตั้ง */
const withoutBlanks = (source: Record<string, string | undefined>) =>
  Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''))

/** อ่านเฉพาะตัวแปรที่ schema ประกาศ และหยุดตั้งแต่เริ่มพร้อมบอกชื่อตัวแปรเมื่อค่าไม่ถูกต้อง */
export function parseEnv<S extends z.ZodType>(
  schema: S,
  source: Record<string, string | undefined> = process.env,
) {
  const result = schema.safeParse(withoutBlanks(source))
  if (!result.success) throw new Error(`ตัวแปรแวดล้อมไม่ถูกต้อง\n${z.prettifyError(result.error)}`)
  return result.data
}

export const readEnv = (source?: Record<string, string | undefined>): Env => parseEnv(EnvSchema, source)

export const clickHouseOptions = (env: Env) => ({
  url: env.CLICKHOUSE_URL,
  username: env.CLICKHOUSE_USER,
  password: env.CLICKHOUSE_PASSWORD,
  database: env.CLICKHOUSE_DB,
})
