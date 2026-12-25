import { OrganizationRoleSchema } from '@vitthas/contracts'
import { index, pgEnum, primaryKey, snakeCase, text, unique, uuid } from 'drizzle-orm/pg-core'
import { user } from './account'
import { createdAt, id, time, updatedAt } from './columns'

export const organizationRole = pgEnum('organization_role', OrganizationRoleSchema.enum)

/** ขอบเขตของการมองเห็น โปรเจกต์และข้อมูลทั้งหมดของโปรเจกต์เห็นได้เฉพาะสมาชิกขององค์กร */
export const organization = snakeCase.table('organization', {
  id: id(),
  name: text().notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

const organizationId = () =>
  uuid()
    .notNull()
    .references(() => organization.id, { onDelete: 'cascade' })

export const organizationMember = snakeCase.table(
  'organization_member',
  {
    organizationId: organizationId(),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    role: organizationRole().notNull(),
    createdAt: createdAt(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.userId] }), index().on(table.userId)],
)

/**
 * คำเชิญที่ยังไม่มีคนใช้ ใช้แล้วลบทิ้ง
 * ไม่เก็บลิงก์ เพราะคำนวณได้จาก `id` กับ VITTHAS_SECRET ผู้ที่อ่านฐานข้อมูลได้จึงเข้าองค์กรไม่ได้
 */
export const invitation = snakeCase.table(
  'invitation',
  {
    id: id(),
    organizationId: organizationId(),
    email: text().notNull(),
    role: organizationRole().notNull(),
    createdBy: uuid().references(() => user.id, { onDelete: 'set null' }),
    expiresAt: time().notNull(),
    createdAt: createdAt(),
  },
  (table) => [unique().on(table.organizationId, table.email)],
)
