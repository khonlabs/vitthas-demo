import { z } from 'zod'
import { LayerSchema, LayerTimesSchema } from './common'

export const DeploySourceSchema = z.enum(['detected', 'reported'])

export const DeploySchema = z.object({
  id: z.string(),
  service: z.string(),
  environment: z.string(),
  version: z.string(),
  previousVersion: z.string().nullable(),
  ts: z.number(),
  /** detected คือระบบเห็นเวอร์ชันใหม่เอง จึงไม่มีข้อมูล commit */
  source: DeploySourceSchema,
  commit: z.string().nullable(),
  message: z.string().nullable(),
  author: z.string().nullable(),
  filesChanged: z.array(z.string()),
})
export type Deploy = z.infer<typeof DeploySchema>

/** body ของ `POST /v1/deploys` ที่ CI เรียกด้วย API key ของโปรเจกต์ */
export const ReportDeployInputSchema = z.object({
  service: z.string().min(1).max(200),
  version: z.string().min(1).max(200),
  environment: z.string().min(1).max(100).default('default'),
  commit: z.string().max(64).optional(),
  message: z.string().max(1000).optional(),
  author: z.string().max(200).optional(),
  filesChanged: z.array(z.string().max(500)).max(500).default([]),
  deployedAt: z.iso.datetime({ offset: true }).optional(),
})
export type ReportDeployInput = z.infer<typeof ReportDeployInputSchema>

const RouteSideSchema = z.object({
  count: z.number(),
  /** p95 และเวลาแยกตามชั้นคิดจากคำขอที่สำเร็จ คำขอที่ล้มเหลวจึงไม่ทำให้ดูเร็วหรือช้าผิดไป */
  p95: z.number(),
  errorRate: z.number(),
  /** เวลาเฉลี่ยต่อคำขอ */
  layers: LayerTimesSchema,
})
export type RouteSide = z.infer<typeof RouteSideSchema>

export const RouteCompareSchema = z.object({
  routeId: z.string(),
  method: z.string(),
  path: z.string(),
  before: RouteSideSchema,
  after: RouteSideSchema,
  /** unsure คือคำขอน้อยเกินกว่าจะสรุป */
  verdict: z.enum(['slower', 'faster', 'errors', 'same', 'unsure']),
  /** ชั้นที่เวลาเฉลี่ยเปลี่ยนมากที่สุด */
  topLayer: LayerSchema,
  topLayerDelta: z.number(),
})
export type RouteCompare = z.infer<typeof RouteCompareSchema>

export const DeployDetailSchema = z.object({
  deploy: DeploySchema,
  windowMinutes: z.number(),
  /** สั้นกว่า windowMinutes เมื่อเพิ่ง deploy ไปไม่นาน */
  afterMinutes: z.number(),
  routes: z.array(RouteCompareSchema),
  newErrors: z.array(
    z.object({ fingerprint: z.string(), type: z.string(), message: z.string(), count: z.number() }),
  ),
})
export type DeployDetail = z.infer<typeof DeployDetailSchema>

/** route ที่แย่ลงหลัง deploy พร้อม trace ตัวอย่างให้เปิดดู */
export const InsightSchema = z.object({
  deploy: DeploySchema,
  route: RouteCompareSchema,
  /** null เมื่อ sampling ไม่ได้เก็บ trace ของช่วงนั้นไว้ */
  sampleTraceId: z.string().nullable(),
})
export type Insight = z.infer<typeof InsightSchema>
