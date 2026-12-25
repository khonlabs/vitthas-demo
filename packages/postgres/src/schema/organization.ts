import { OrganizationRoleSchema } from '@vitthas/contracts'
import { index, pgEnum, primaryKey, snakeCase, text, unique, uuid } from 'drizzle-orm/pg-core'
import { user } from './account'
import { createdAt, id, time, updatedAt } from './columns'

export const organizationRole = pgEnum('organization_role', OrganizationRoleSchema.enum)

/** The boundary of visibility. Only members of an organization can see its projects and their data. */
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
 * Invites nobody has used yet. A used invite is deleted.
 * The link is not stored, because it is derived from `id` and VITTHAS_SECRET, so reading the database does not let anyone into the organization.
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
