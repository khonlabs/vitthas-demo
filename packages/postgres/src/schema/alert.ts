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
    /** null คือทุก route */
    routeId: text(),
    threshold: doublePrecision().notNull(),
    windowMinutes: integer().$type<AlertCondition['windowMinutes']>().notNull(),
    channel: alertChannel().notNull(),
    target: text().notNull(),
    enabled: boolean().notNull().default(true),
    /** ประเมินเฉพาะสิ่งที่เกิดหลังเวลานี้ เริ่มใหม่เมื่อเปิดกฎหรือเปลี่ยนเงื่อนไข */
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
    // กฎหนึ่งแจ้งเตือนค้างอยู่ได้ครั้งละหนึ่งเหตุการณ์
    uniqueIndex('alert_incident_open').on(table.ruleId).where(sql`${table.endedAt} is null`),
  ],
)

export const notificationEvent = pgEnum('notification_event', AlertEventSchema.enum)
export const deliveryStatus = pgEnum('delivery_status', DeliveryStatusSchema.enum)

/** คิวส่งการแจ้งเตือน บันทึกพร้อมเหตุการณ์ใน transaction เดียว process หยุดกลางคันก็ไม่ตกหล่น */
export const notificationDelivery = snakeCase.table(
  'notification_delivery',
  {
    id: id(),
    incidentId: uuid()
      .notNull()
      .references(() => alertIncident.id, { onDelete: 'cascade' }),
    event: notificationEvent().notNull(),
    /** เก็บเนื้อหาตอนเกิดเหตุ รหัสเดิมจึงหมายถึงข้อความเดิมเสมอ */
    notice: jsonb().$type<AlertNotice>().notNull(),
    status: deliveryStatus().notNull().default('pending'),
    attempts: integer().notNull().default(0),
    /** ระหว่างกำลังส่งเป็นเวลาที่ถือว่าผู้ส่งเดิมหายไปแล้ว */
    nextAttemptAt: time().notNull().defaultNow(),
    lastError: text(),
    sentAt: time(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.incidentId), index().on(table.status, table.nextAttemptAt)],
)
