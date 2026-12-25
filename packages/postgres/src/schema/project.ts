import { DEFAULT_SAMPLING_POLICY, DeploySourceSchema, SampleStatusSchema } from '@vitthas/contracts'
import { sql } from 'drizzle-orm'
import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgEnum,
  snakeCase,
  text,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'
import { user } from './account'
import { createdAt, id, time, updatedAt } from './columns'
import { organization } from './organization'

export const sampleStatus = pgEnum('sample_status', SampleStatusSchema.enum)

export const project = snakeCase.table(
  'project',
  {
    id: id(),
    organizationId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    /** ใช้ใน URL ไม่เปลี่ยนเมื่อเปลี่ยนชื่อ ลิงก์ที่แชร์ไปแล้วจึงไม่เสีย */
    slug: text().notNull().unique(),
    name: text().notNull(),
    /** มีค่าเมื่อเป็นข้อมูลตัวอย่าง worker เติมข้อมูลให้ตัวที่ยังเป็น `preparing` */
    sample: sampleStatus(),
    createdBy: uuid().references(() => user.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index().on(table.organizationId)],
)

const projectId = () =>
  uuid()
    .notNull()
    .references(() => project.id, { onDelete: 'cascade' })

export const apiKey = snakeCase.table(
  'api_key',
  {
    id: id(),
    projectId: projectId(),
    name: text().notNull(),
    prefix: text().notNull(),
    /** SHA-256 เพียงพอเพราะ key สุ่มมา 192 bit จึงไล่เดาไม่ได้เหมือนรหัสผ่าน */
    keyHash: text().notNull().unique(),
    createdBy: uuid().references(() => user.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    lastUsedAt: time(),
    revokedAt: time(),
  },
  (table) => [index().on(table.projectId)],
)

export const samplingPolicy = snakeCase.table('sampling_policy', {
  projectId: uuid()
    .primaryKey()
    .references(() => project.id, { onDelete: 'cascade' }),
  keepErrors: boolean().notNull().default(DEFAULT_SAMPLING_POLICY.keepErrors),
  slowMs: integer().notNull().default(DEFAULT_SAMPLING_POLICY.slowMs),
  baselinePercent: doublePrecision().notNull().default(DEFAULT_SAMPLING_POLICY.baselinePercent),
  updatedAt: updatedAt(),
})

export const deploymentSource = pgEnum('deployment_source', DeploySourceSchema.enum)

export const deployment = snakeCase.table(
  'deployment',
  {
    id: id(),
    projectId: projectId(),
    service: text().notNull(),
    environment: text().notNull(),
    version: text().notNull(),
    source: deploymentSource().notNull(),
    commitSha: text(),
    message: text(),
    author: text(),
    filesChanged: text().array().notNull().default(sql`'{}'`),
    deployedAt: time().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    // CI แจ้งก่อนหรือหลังที่ระบบตรวจพบเองก็ได้ ทั้งสองทางต้องลงแถวเดียวกัน
    unique().on(table.projectId, table.service, table.environment, table.version),
    index().on(table.projectId, table.deployedAt),
  ],
)
