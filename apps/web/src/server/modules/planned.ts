import {
  AlertConditionSchema,
  AlertInputSchema,
  AlertPreviewSchema,
  AlertRuleSchema,
  DeployDetailSchema,
  ErrorDetailSchema,
  ErrorGroupSchema,
  InsightSchema,
  IssueExplanationSchema,
  IssueSchema,
  ProjectSummarySchema,
  RangeSchema,
  RouteDetailSchema,
  RouteStatsSchema,
  SamplingPolicySchema,
  SamplingResultSchema,
  ScopeQuerySchema,
  UpdateIssueStatusInputSchema,
} from '@vitthas/contracts'
import { Elysia } from 'elysia'
import { z } from 'zod'
import type { Context } from '../context'
import { NotBuiltError } from '../errors'
import { guards } from '../guards'

const notBuilt = () => {
  throw new NotBuiltError()
}

const ServiceQuerySchema = ScopeQuerySchema.pick({ service: true })
const RangeQuerySchema = z.object({ range: RangeSchema.default('6h') })

/**
 * endpoint ที่ตกลงรูปแบบข้อมูลแล้วแต่ยังไม่ได้เขียนการทำงาน ใครรับส่วนไหนดู docs/wiki/plan.md
 * ผู้ที่รับไปทำย้าย route ออกจากไฟล์นี้ไปไว้ใน module ของตัวเอง หน้าจอที่เรียกอยู่แล้วจะใช้งานได้ทันที
 */
export const planned = (context: Context) =>
  new Elysia({ name: 'planned', prefix: '/projects' })
    .use(guards(context))
    .get(
      '/summaries',
      { user: true, query: RangeQuerySchema, response: z.array(ProjectSummarySchema) },
      notBuilt,
    )
    .group('/:project', (project) =>
      project
        .get(
          '/insights',
          { project: true, query: ScopeQuerySchema, response: z.array(InsightSchema) },
          notBuilt,
        )
        .get(
          '/routes',
          { project: true, query: ScopeQuerySchema, response: z.array(RouteStatsSchema) },
          notBuilt,
        )
        .get(
          '/routes/:route',
          { project: true, query: RangeQuerySchema, response: RouteDetailSchema },
          notBuilt,
        )
        .get(
          '/errors',
          { project: true, query: ServiceQuerySchema, response: z.array(ErrorGroupSchema) },
          notBuilt,
        )
        .get('/errors/:fingerprint', { project: true, response: ErrorDetailSchema }, notBuilt)
        .patch('/errors/:fingerprint', { project: true, body: UpdateIssueStatusInputSchema }, notBuilt)
        .get(
          '/deploys',
          { project: true, query: ServiceQuerySchema, response: z.array(DeployDetailSchema) },
          notBuilt,
        )
        .get('/deploys/:deploy', { project: true, response: DeployDetailSchema }, notBuilt)
        .get('/alerts', { project: true, response: z.array(AlertRuleSchema) }, notBuilt)
        .post('/alerts', { project: true, body: AlertInputSchema }, notBuilt)
        .post(
          '/alerts/preview',
          { project: true, body: AlertConditionSchema, response: AlertPreviewSchema },
          notBuilt,
        )
        .patch('/alerts/:alert', { project: true, body: z.object({ enabled: z.boolean() }) }, notBuilt)
        .delete('/alerts/:alert', { project: true }, notBuilt)
        .get('/issues', { project: true, response: z.array(IssueSchema) }, notBuilt)
        .get('/issues/:issue', { project: true, response: IssueSchema }, notBuilt)
        .patch('/issues/:issue', { project: true, body: UpdateIssueStatusInputSchema }, notBuilt)
        .post('/issues/:issue/explanation', { project: true, response: IssueExplanationSchema }, notBuilt)
        .get('/sampling', { project: true, response: SamplingPolicySchema }, notBuilt)
        .put('/sampling', { project: true, body: SamplingPolicySchema }, notBuilt)
        .post(
          '/sampling/preview',
          { project: true, body: SamplingPolicySchema, response: SamplingResultSchema },
          notBuilt,
        ),
    )
