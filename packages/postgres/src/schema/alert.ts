import { AlertChannelSchema, AlertMetricSchema } from '@vitthas/contracts'
import { sql } from 'drizzle-orm'
import {
  boolean,
  doublePrecision,
  index,
  integer,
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
    /** null คือทุก route */
    routeId: text(),
    threshold: doublePrecision().notNull(),
    windowMinutes: integer().notNull(),
    channel: alertChannel().notNull(),
    target: text().notNull(),
    enabled: boolean().notNull().default(true),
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
    // กฎหนึ่งแจ้งเตือนค้างอยู่ได้ครั้งละหนึ่งเหตุการณ์
    uniqueIndex('alert_incident_open').on(table.ruleId).where(sql`${table.endedAt} is null`),
  ],
)

export const notificationEvent = pgEnum('notification_event', ['firing', 'recovered'])
export const deliveryStatus = pgEnum('delivery_status', ['pending', 'sent', 'failed'])

/** คิวส่งการแจ้งเตือน บันทึกพร้อมเหตุการณ์ใน transaction เดียว process หยุดกลางคันก็ไม่ตกหล่น */
export const notificationDelivery = snakeCase.table(
  'notification_delivery',
  {
    id: id(),
    incidentId: uuid()
      .notNull()
      .references(() => alertIncident.id, { onDelete: 'cascade' }),
    event: notificationEvent().notNull(),
    status: deliveryStatus().notNull().default('pending'),
    attempts: integer().notNull().default(0),
    nextAttemptAt: time().notNull().defaultNow(),
    lastError: text(),
    sentAt: time(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.incidentId), index().on(table.status, table.nextAttemptAt)],
)
