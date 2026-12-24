import { z } from 'zod'

/* ---------- ค่าพื้นฐาน ---------- */

export const FrameworkSchema = z.enum([
  'express',
  'fastify',
  'nestjs',
  'hono',
  'elysia',
  'koa',
  'hapi',
  'h3',
  'adonisjs',
  'fastapi',
  'django-rest',
  'django-ninja',
  'flask',
  'starlette',
  'litestar',
  'blacksheep',
  'gin',
  'fiber',
  'echo',
  'chi',
  'aspnet',
  'laravel',
  'spring',
])
export type Framework = z.infer<typeof FrameworkSchema>

export const ServiceIdSchema = z.string()
export type ServiceId = z.infer<typeof ServiceIdSchema>

/** ชั้นกลางที่ทุก adapter แปลงมาหา (attribute `fw.layer`) */
export const LayerSchema = z.enum([
  'request',
  'middleware',
  'guard',
  'pipe',
  'handler',
  'provider',
  'db',
  'external',
])
export type Layer = z.infer<typeof LayerSchema>

export const RangeSchema = z.enum(['1h', '6h', '24h'])
export type Range = z.infer<typeof RangeSchema>

export const ScopeSchema = z.object({
  project: z.string(),
  range: RangeSchema,
  /** 'all' หรือรหัสบริการในโปรเจกต์ */
  service: ServiceIdSchema,
})
export type Scope = z.infer<typeof ScopeSchema>

/** ตัวกรองที่ทุกหน้าใช้ร่วมกัน อยู่ใน URL จึงแชร์ลิงก์แล้วเห็นภาพเดียวกัน */
export const ScopeSearchSchema = z.object({
  project: z.string().optional().catch(undefined),
  range: RangeSchema.optional().catch(undefined),
  service: ServiceIdSchema.optional().catch(undefined),
})
export type ScopeSearch = z.infer<typeof ScopeSearchSchema>

export const ProjectSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  services: z.array(
    z.object({ id: ServiceIdSchema, framework: FrameworkSchema, kind: z.enum(['http', 'worker']) }),
  ),
  routes: z.array(
    z.object({
      id: z.string(),
      method: z.string(),
      path: z.string(),
      service: ServiceIdSchema,
      via: z.array(ServiceIdSchema),
    }),
  ),
})
export type Project = z.infer<typeof ProjectSchema>

const LayerTimesSchema = z.record(LayerSchema, z.number())
export type LayerTimes = z.infer<typeof LayerTimesSchema>

/* ---------- trace ---------- */

export const StackFrameSchema = z.object({
  fn: z.string(),
  file: z.string(),
  line: z.number(),
  inApp: z.boolean(),
})
export type StackFrame = z.infer<typeof StackFrameSchema>

export const SpanErrorSchema = z.object({
  type: z.string(),
  message: z.string(),
  stack: z.array(StackFrameSchema),
  fingerprint: z.string(),
})
export type SpanError = z.infer<typeof SpanErrorSchema>

export const SpanSchema = z.object({
  id: z.string(),
  parentId: z.string().nullable(),
  service: ServiceIdSchema,
  framework: FrameworkSchema,
  name: z.string(),
  layer: LayerSchema,
  /** ชื่อที่เฟรมเวิร์กนั้นใช้เรียกเอง เช่น preHandler hook */
  native: z.string(),
  start: z.number(),
  duration: z.number(),
  self: z.number(),
  failed: z.boolean(),
  error: SpanErrorSchema.nullable(),
  attributes: z.record(z.string(), z.union([z.string(), z.number()])),
})
export type Span = z.infer<typeof SpanSchema>

export const TraceSummarySchema = z.object({
  id: z.string(),
  routeId: z.string(),
  method: z.string(),
  path: z.string(),
  service: ServiceIdSchema,
  version: z.string(),
  ts: z.number(),
  duration: z.number(),
  status: z.number(),
  failed: z.boolean(),
  layers: LayerTimesSchema,
  fingerprint: z.string().nullable(),
})
export type TraceSummary = z.infer<typeof TraceSummarySchema>

/* ---------- deploy ---------- */

export const DeploySchema = z.object({
  id: z.string(),
  service: ServiceIdSchema,
  version: z.string(),
  previousVersion: z.string(),
  ts: z.number(),
  commit: z.string(),
  message: z.string(),
  author: z.string(),
  filesChanged: z.array(z.string()),
})
export type Deploy = z.infer<typeof DeploySchema>

export const RouteCompareSchema = z.object({
  routeId: z.string(),
  method: z.string(),
  path: z.string(),
  before: z.object({ count: z.number(), p95: z.number(), errorRate: z.number(), layers: LayerTimesSchema }),
  after: z.object({ count: z.number(), p95: z.number(), errorRate: z.number(), layers: LayerTimesSchema }),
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

/* ---------- ภาพรวม / route ---------- */

export const BucketSchema = z.object({
  ts: z.number(),
  count: z.number(),
  errors: z.number(),
  p50: z.number().nullable(),
  p95: z.number().nullable(),
})
export type Bucket = z.infer<typeof BucketSchema>

export const StatsSchema = z.object({
  count: z.number(),
  p50: z.number(),
  p95: z.number(),
  errorRate: z.number(),
})
export type Stats = z.infer<typeof StatsSchema>

export const RouteStatsSchema = StatsSchema.extend({
  id: z.string(),
  method: z.string(),
  path: z.string(),
  service: ServiceIdSchema,
  framework: FrameworkSchema,
  layers: LayerTimesSchema,
  trend: z.array(z.number().nullable()),
})
export type RouteStats = z.infer<typeof RouteStatsSchema>

export const InsightSchema = z.object({
  deploy: DeploySchema,
  route: RouteCompareSchema,
  sampleTraceId: z.string(),
})
export type Insight = z.infer<typeof InsightSchema>

/** จุดบนกราฟ หนึ่งจุดคือหนึ่งคำขอ เก็บเป็นคอลัมน์เพื่อให้เล็กและวาดได้เร็ว */
export const PointsSchema = z.object({
  routes: z.array(z.string()),
  id: z.array(z.string()),
  ts: z.array(z.number()),
  duration: z.array(z.number()),
  /** ลำดับใน routes */
  route: z.array(z.number()),
  status: z.array(z.number()),
})
export type Points = z.infer<typeof PointsSchema>

/** สถิติรายช่วงเวลาและ deploy ที่เกิดในช่วงเดียวกัน */
export const TimelineSchema = z.object({
  buckets: z.array(BucketSchema),
  bucketMs: z.number(),
  deploys: z.array(DeploySchema),
})

export const OverviewSchema = z.object({
  stats: StatsSchema,
  previous: StatsSchema.nullable(),
  insights: z.array(InsightSchema),
  services: z.array(
    StatsSchema.extend({
      service: ServiceIdSchema,
      framework: FrameworkSchema,
      version: z.string(),
      layers: LayerTimesSchema,
    }),
  ),
})

export const ProjectSummarySchema = z.object({
  id: z.string(),
  stats: StatsSchema,
  trend: z.array(z.number().nullable()),
  openErrors: z.number(),
  insights: z.array(InsightSchema),
})
export type ProjectSummary = z.infer<typeof ProjectSummarySchema>

export const RouteDetailSchema = z.object({
  route: RouteStatsSchema,
  slowest: z.array(TraceSummarySchema),
  failed: z.array(TraceSummarySchema),
})

/* ---------- search params ---------- */

export const RoutesSearchSchema = z.object({
  q: z.string().optional().catch(undefined),
  sort: z.enum(['count', 'p50', 'p95', 'errorRate']).optional().catch(undefined),
})

export type RoutesSearch = z.infer<typeof RoutesSearchSchema>

export const RequestsSearchSchema = z.object({
  q: z.string().optional().catch(undefined),
  status: z.enum(['ok', '4xx', 'error']).optional().catch(undefined),
  route: z.string().optional().catch(undefined),
  sort: z.enum(['recent', 'slow']).optional().catch(undefined),
  page: z.number().int().min(1).optional().catch(undefined),
  /** พื้นที่ที่ลากเลือกบนกราฟ: ช่วงเวลาและช่วง latency */
  from: z.number().optional().catch(undefined),
  to: z.number().optional().catch(undefined),
  min: z.number().optional().catch(undefined),
  max: z.number().optional().catch(undefined),
})
export type RequestsSearch = z.infer<typeof RequestsSearchSchema>
/** ตัวกรองที่กราฟและรายการใช้ร่วมกัน จึงเป็นคำขอชุดเดียวกันเสมอ */
export type RequestFilter = Pick<RequestsSearch, 'q' | 'status' | 'route'>

export const RequestsPageSchema = z.object({
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
  items: z.array(TraceSummarySchema),
})

export const TraceDetailSchema = z.object({
  trace: TraceSummarySchema,
  spans: z.array(SpanSchema),
  deploy: DeploySchema.nullable(),
  routeP50: z.number(),
})

/* ---------- ข้อผิดพลาด ---------- */

export const ErrorStatusSchema = z.enum(['open', 'resolved', 'ignored'])
export type ErrorStatus = z.infer<typeof ErrorStatusSchema>

export const ErrorsSearchSchema = z.object({
  status: ErrorStatusSchema.optional().catch(undefined),
})

export const ErrorGroupSchema = z.object({
  fingerprint: z.string(),
  type: z.string(),
  message: z.string(),
  service: ServiceIdSchema,
  layer: LayerSchema,
  native: z.string(),
  thrownIn: z.string(),
  routeId: z.string(),
  method: z.string(),
  path: z.string(),
  count: z.number(),
  firstSeen: z.number(),
  lastSeen: z.number(),
  trend: z.array(z.number()),
  status: ErrorStatusSchema,
  suspectDeploy: DeploySchema.nullable(),
})
export type ErrorGroup = z.infer<typeof ErrorGroupSchema>

export const ErrorDetailSchema = z.object({
  group: ErrorGroupSchema,
  stack: z.array(StackFrameSchema),
  /** ข้อความดิบที่ต่างกันแต่ถูกยุบมาเป็นกลุ่มเดียว */
  rawMessages: z.array(z.string()),
  fingerprintInput: z.array(z.string()),
  buckets: z.array(z.object({ ts: z.number(), count: z.number() })),
  bucketMs: z.number(),
  traces: z.array(TraceSummarySchema),
})

/* ---------- การแจ้งเตือน ---------- */

export const AlertMetricSchema = z.enum(['p95', 'errorRate', 'newError'])
export type AlertMetric = z.infer<typeof AlertMetricSchema>

export const AlertInputSchema = z
  .object({
    name: z.string().trim().min(3, 'ตั้งชื่ออย่างน้อย 3 ตัวอักษร').max(60, 'ชื่อยาวเกิน 60 ตัวอักษร'),
    metric: AlertMetricSchema,
    routeId: z.string(),
    threshold: z.number({ error: 'ใส่เกณฑ์เป็นตัวเลข' }).positive('เกณฑ์ต้องมากกว่า 0'),
    windowMinutes: z.number().int().positive(),
    channel: z.enum(['webhook', 'email']),
    target: z.string().trim(),
  })
  .superRefine((v, ctx) => {
    const ok =
      v.channel === 'email' ? z.email().safeParse(v.target).success : z.url().safeParse(v.target).success
    if (!ok)
      ctx.addIssue({
        code: 'custom',
        path: ['target'],
        message:
          v.channel === 'email'
            ? 'ใส่อีเมลให้ถูกต้อง เช่น dev@example.com'
            : 'ใส่ URL ให้ครบ เช่น https://example.com/hook',
      })
    if (v.metric === 'errorRate' && v.threshold > 100)
      ctx.addIssue({ code: 'custom', path: ['threshold'], message: 'อัตราข้อผิดพลาดต้องไม่เกิน 100%' })
  })
export type AlertInput = z.infer<typeof AlertInputSchema>

export const AlertIncidentSchema = z.object({
  /** เวลาที่กฎเริ่มแจ้งเตือน */
  start: z.number(),
  end: z.number().nullable(),
  peak: z.number(),
})

export const AlertRuleSchema = z.object({
  id: z.string(),
  name: z.string(),
  metric: AlertMetricSchema,
  routeId: z.string(),
  threshold: z.number(),
  windowMinutes: z.number(),
  channel: z.enum(['webhook', 'email']),
  target: z.string(),
  enabled: z.boolean(),
  current: z.number().nullable(),
  firing: z.boolean(),
  incidents: z.array(AlertIncidentSchema),
  series: z.array(z.object({ ts: z.number(), value: z.number().nullable() })),
})
export type AlertRule = z.infer<typeof AlertRuleSchema>

/** ผลการประเมินย้อนหลังของกฎที่ยังไม่ได้บันทึก */
export const AlertConditionSchema = z.object({
  metric: AlertMetricSchema,
  routeId: z.string(),
  threshold: z.number().positive(),
  windowMinutes: z.number().int().positive(),
})
export type AlertCondition = z.infer<typeof AlertConditionSchema>
export const AlertPreviewSchema = AlertRuleSchema.pick({
  current: true,
  firing: true,
  incidents: true,
  series: true,
}).extend({
  /** เงื่อนไขที่ใช้ประเมินชุดนี้ */
  condition: AlertConditionSchema,
})
export type AlertPreview = z.infer<typeof AlertPreviewSchema>

/* ---------- sampling ---------- */

export const SamplingPolicySchema = z.object({
  keepErrors: z.boolean(),
  slowMs: z.number().min(50).max(2000),
  baselinePercent: z.number().min(0).max(100),
})
export type SamplingPolicy = z.infer<typeof SamplingPolicySchema>

export const SamplingResultSchema = z.object({
  total: z.number(),
  errors: z.number(),
  slow: z.number(),
  baseline: z.number(),
  dropped: z.number(),
  errorsTotal: z.number(),
  errorsLost: z.number(),
})
export type SamplingResult = z.infer<typeof SamplingResultSchema>
