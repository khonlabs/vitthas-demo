import {
  type Evidence,
  type Explanation,
  ExplanationStatusSchema,
  IssueKindSchema,
  IssueStatusSchema,
} from '@vitthas/contracts'
import { sql } from 'drizzle-orm'
import {
  index,
  integer,
  jsonb,
  pgEnum,
  snakeCase,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { user } from './account'
import { createdAt, id, time, updatedAt } from './columns'
import { deployment, project } from './project'

export const issueKind = pgEnum('issue_kind', IssueKindSchema.enum)
export const issueStatus = pgEnum('issue_status', IssueStatusSchema.enum)

/** ปัญหาหนึ่งเรื่อง ทั้ง error ที่จัดกลุ่มแล้วและปัญหา performance ที่ระบบตรวจพบ ใช้ขั้นตอนจัดการเดียวกัน */
export const issue = snakeCase.table(
  'issue',
  {
    id: id(),
    projectId: uuid()
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    kind: issueKind().notNull(),
    fingerprint: text().notNull(),
    title: text().notNull(),
    status: issueStatus().notNull().default('open'),
    service: text().notNull(),
    routeId: text(),
    evidence: jsonb().$type<Evidence[]>().notNull(),
    suspectDeploymentId: uuid().references(() => deployment.id, { onDelete: 'set null' }),
    firstSeenAt: time().notNull(),
    lastSeenAt: time().notNull(),
    resolvedAt: time(),
    resolvedBy: uuid().references(() => user.id, { onDelete: 'set null' }),
    /** เวลาที่ปัญหาซึ่งแก้แล้วกลับมาเกิดอีก */
    reopenedAt: time(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique().on(table.projectId, table.fingerprint),
    index().on(table.projectId, table.status, table.lastSeenAt),
    index().on(table.suspectDeploymentId),
  ],
)

export const explanationStatus = pgEnum('explanation_status', ExplanationStatusSchema.enum)

export const issueExplanation = snakeCase.table(
  'issue_explanation',
  {
    id: id(),
    issueId: uuid()
      .notNull()
      .references(() => issue.id, { onDelete: 'cascade' }),
    status: explanationStatus().notNull().default('pending'),
    provider: text().notNull(),
    model: text().notNull(),
    /** สำเนาของหลักฐานตอนที่ขอ รหัสที่ `content` อ้างจึงชี้ค่าเดิมเสมอแม้หลักฐานของปัญหาเปลี่ยนไป */
    evidence: jsonb().$type<Evidence[]>().notNull(),
    content: jsonb().$type<Explanation>(),
    error: text(),
    inputTokens: integer(),
    outputTokens: integer(),
    requestedBy: uuid().references(() => user.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    completedAt: time(),
  },
  (table) => [
    index().on(table.issueId, table.createdAt),
    // หลายคนกดขอพร้อมกันได้คำอธิบายเดียว และ worker หางานที่รออยู่ได้โดยไม่อ่านทั้งตาราง
    uniqueIndex('issue_explanation_pending').on(table.issueId).where(sql`${table.status} = 'pending'`),
  ],
)
