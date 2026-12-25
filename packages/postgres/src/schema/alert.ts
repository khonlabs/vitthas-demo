import {
  AlertChannelSchema,
  type AlertCondition,
  AlertEventSchema,
  AlertMetricSchema,
  type AlertNotice,
  DeliveryStatusSchema,
} from '@vitthas/contracts'
import { sql } from 'drizzle-orm'
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  snakeCase,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { user } from './account'
import { createdAt, id, time, updatedAt } from './columns'
import { project } from './project'

export const alertMetric = pgEnum('alert_metric', AlertMetricSchema.enum)
export const alertChannel = pgEnum('alert_channel', AlertChannelSchema.enum)

export const alertRule = snakeCase.table(
  'alert_rule',
  {
    id: id(),
    projectId: uuid()
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    metric: alertMetric().notNull(),
    /** Null means every route */
    routeId: text(),
    threshold: doublePrecision().notNull(),
    windowMinutes: integer().$type<AlertCondition['windowMinutes']>().notNull(),
    channel: alertChannel().notNull(),
    target: text().notNull(),
    enabled: boolean().notNull().default(true),
    /** Only what happens after this time is evaluated. Restarts when the rule is turned on or its condition changes. */
    watchingSince: time().notNull().defaultNow(),
    createdBy: uuid().references(() => user.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index().on(table.projectId)],
)

export const alertIncident = snakeCase.table(
  'alert_incident',
  {
    id: id(),
    ruleId: uuid()
      .notNull()
      .references(() => alertRule.id, { onDelete: 'cascade' }),
    startedAt: time().notNull(),
    endedAt: time(),
    peakValue: doublePrecision().notNull(),
  },
  (table) => [
    index().on(table.ruleId, table.startedAt),
    // A rule can have only one open incident at a time
    uniqueIndex('alert_incident_open')
      .on(table.ruleId)
      .where(sql`${table.endedAt} is null`),
  ],
)

export const notificationEvent = pgEnum('notification_event', AlertEventSchema.enum)
export const deliveryStatus = pgEnum('delivery_status', DeliveryStatusSchema.enum)

/** The delivery queue. Saved with the incident in one transaction, so nothing is lost when the process stops halfway. */
export const notificationDelivery = snakeCase.table(
  'notification_delivery',
  {
    id: id(),
    incidentId: uuid()
      .notNull()
      .references(() => alertIncident.id, { onDelete: 'cascade' }),
    event: notificationEvent().notNull(),
    /** The content is stored when it happens, so the same id always means the same message */
    notice: jsonb().$type<AlertNotice>().notNull(),
    status: deliveryStatus().notNull().default('pending'),
    attempts: integer().notNull().default(0),
    /** While sending, this is when the current sender counts as gone */
    nextAttemptAt: time().notNull().defaultNow(),
    lastError: text(),
    sentAt: time(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.incidentId), index().on(table.status, table.nextAttemptAt)],
)
