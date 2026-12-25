import { z } from 'zod'
import { FrameworkSchema, StatsSchema } from './common'
import { InsightSchema } from './deploy'

export const ServiceSchema = z.object({
  /** ค่า `service.name` ที่แอปส่งมา */
  id: z.string(),
  framework: FrameworkSchema,
  kind: z.enum(['http', 'worker']),
})
export type Service = z.infer<typeof ServiceSchema>

export const RouteRefSchema = z.object({
  id: z.string(),
  method: z.string(),
  path: z.string(),
  service: z.string(),
})
export type RouteRef = z.infer<typeof RouteRefSchema>

/** ข้อมูลตัวอย่างใช้เวลาเตรียมหลายวินาที หน้าจอรอจนเป็น `ready` จึงแสดง */
export const SampleStatusSchema = z.enum(['preparing', 'ready'])
export type SampleStatus = z.infer<typeof SampleStatusSchema>

export const ProjectSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  /** ใช้ใน URL ของหน้าเว็บและ API */
  slug: z.string(),
  name: z.string(),
  /** null คือโปรเจกต์จริง */
  sample: SampleStatusSchema.nullable(),
  services: z.array(ServiceSchema),
  routes: z.array(RouteRefSchema),
})
export type Project = z.infer<typeof ProjectSchema>

export const CreateProjectInputSchema = z.object({
  name: z.string().trim().min(1, 'ตั้งชื่อโปรเจกต์').max(60, 'ชื่อยาวเกิน 60 ตัวอักษร'),
})
export type CreateProjectInput = z.infer<typeof CreateProjectInputSchema>

export const RenameProjectInputSchema = CreateProjectInputSchema

export const ApiKeySchema = z.object({
  id: z.string(),
  name: z.string(),
  /** ส่วนต้นของ key ไว้ให้จำได้ว่าเป็นตัวไหน */
  prefix: z.string(),
  createdAt: z.number(),
  lastUsedAt: z.number().nullable(),
})
export type ApiKey = z.infer<typeof ApiKeySchema>

/** `secret` ส่งกลับครั้งเดียวตอนสร้าง ฐานข้อมูลเก็บเฉพาะ hash */
export const CreatedApiKeySchema = ApiKeySchema.extend({ secret: z.string() })
export type CreatedApiKey = z.infer<typeof CreatedApiKeySchema>

export const CreateApiKeyInputSchema = z.object({
  name: z.string().trim().min(1, 'ตั้งชื่อให้จำได้ว่าใช้ที่ไหน').max(60, 'ชื่อยาวเกิน 60 ตัวอักษร'),
})
export type CreateApiKeyInput = z.infer<typeof CreateApiKeyInputSchema>

/** สิ่งที่ผู้ใช้ต้องรู้เพื่อให้แอปส่ง trace เข้ามาได้ */
export const ProjectConnectionSchema = z.object({
  /** ที่อยู่ของตัวรับ OTLP เมื่อมองจากเครื่องที่เปิดหน้าเว็บนี้ */
  endpoint: z.string(),
  apiKeys: z.array(ApiKeySchema),
})
export type ProjectConnection = z.infer<typeof ProjectConnectionSchema>

export const CreatedProjectSchema = z.object({
  slug: z.string(),
  name: z.string(),
  apiKey: CreatedApiKeySchema,
})
export type CreatedProject = z.infer<typeof CreatedProjectSchema>

/** ชื่อระบบจำลองที่ผู้ใช้ใหม่ได้ลอง มีครบทุกเรื่อง: deploy ที่ทำให้ช้า, query ซ้ำ และข้อผิดพลาดใหม่ */
export const SAMPLE_PROJECT = 'Talad Shop'
export const CreatedSampleSchema = CreatedProjectSchema.pick({ slug: true })

/** หน้า onboarding ใช้รอ trace แรก */
export const ProjectActivitySchema = z.object({
  firstTrace: z
    .object({
      id: z.string(),
      service: z.string(),
      framework: FrameworkSchema,
      method: z.string(),
      path: z.string(),
    })
    .nullable(),
  lastSeenAt: z.number().nullable(),
})
export type ProjectActivity = z.infer<typeof ProjectActivitySchema>

export const ProjectSummarySchema = z.object({
  slug: z.string(),
  stats: StatsSchema,
  trend: z.array(z.number().nullable()),
  openErrors: z.number(),
  insights: z.array(InsightSchema),
})
export type ProjectSummary = z.infer<typeof ProjectSummarySchema>
