import { UserRoleSchema } from '@vitthas/contracts'
import { boolean, index, pgEnum, snakeCase, text, uuid } from 'drizzle-orm/pg-core'
import { createdAt, id, time, updatedAt } from './columns'

export const userRole = pgEnum('user_role', UserRoleSchema.enum)

/* user, session, account และ verification เป็นรูปแบบที่ Better Auth กำหนด */

export const user = snakeCase.table('user', {
  id: id(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  role: userRole().notNull().default('member'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const session = snakeCase.table(
  'session',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    token: text().notNull().unique(),
    expiresAt: time().notNull(),
    ipAddress: text(),
    userAgent: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index().on(table.userId)],
)

export const account = snakeCase.table(
  'account',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accountId: text().notNull(),
    providerId: text().notNull(),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: time(),
    refreshTokenExpiresAt: time(),
    scope: text(),
    password: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index().on(table.userId)],
)

export const verification = snakeCase.table(
  'verification',
  {
    id: id(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: time().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index().on(table.identifier)],
)

/** ลิงก์เชิญเข้าทีม ใช้ได้ครั้งเดียว ส่งต่อทางไหนก็ได้ จึงไม่ต้องตั้งค่า SMTP ก่อนชวนคน */
export const invitation = snakeCase.table('invitation', {
  id: id(),
  tokenHash: text().notNull().unique(),
  role: userRole().notNull().default('member'),
  email: text().notNull(),
  createdBy: uuid().references(() => user.id, { onDelete: 'set null' }),
  acceptedBy: uuid().references(() => user.id, { onDelete: 'set null' }),
  acceptedAt: time(),
  expiresAt: time().notNull(),
  createdAt: createdAt(),
})
