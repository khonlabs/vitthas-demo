import { notFound } from '@tanstack/react-router'
import { z } from 'zod'
import * as alerts from '~/mocks/alerts'
import * as db from '~/mocks/db'
import * as deploys from '~/mocks/deploys'
import * as errors from '~/mocks/errors'
import { findProject } from '~/mocks/projects'
import type { ProjectDef } from '~/mocks/projects/types'
import {
  type AlertCondition,
  type AlertInput,
  AlertInputSchema,
  AlertPreviewSchema,
  AlertRuleSchema,
  DeployDetailSchema,
  ErrorDetailSchema,
  ErrorGroupSchema,
  type ErrorStatus,
  OverviewSchema,
  PointsSchema,
  ProjectSchema,
  ProjectSummarySchema,
  type Range,
  type RequestFilter,
  RequestsPageSchema,
  type RequestsSearch,
  RouteDetailSchema,
  RouteStatsSchema,
  type SamplingPolicy,
  SamplingPolicySchema,
  SamplingResultSchema,
  type Scope,
  TimelineSchema,
  TraceDetailSchema,
} from '~/schemas'

/*
 * จุดเดียวที่หน้าจอคุยกับข้อมูล เมื่อมี Query API แล้วให้เปลี่ยนไส้ในเป็น fetch()
 * โดยคง schema เดิมไว้ หน้าจอจะไม่ต้องแก้
 */

const LATENCY_MS = 120

async function respond<S extends z.ZodType>(schema: S, read: () => unknown): Promise<z.output<S>> {
  await new Promise((resolve) => setTimeout(resolve, LATENCY_MS))
  const data = read()
  if (data === null) throw notFound()
  return schema.parse(data)
}

/** ทรัพยากรที่อยู่ในโปรเจกต์ ไม่พบโปรเจกต์ถือว่าไม่พบข้อมูล */
const within = <S extends z.ZodType>(schema: S, projectId: string, read: (project: ProjectDef) => unknown) =>
  respond(schema, () => {
    const project = findProject(projectId)
    return project ? read(project) : null
  })

const Done = z.undefined()

export const api = {
  projects: () => respond(z.array(ProjectSchema), db.listProjects),
  projectSummaries: (range: Range) =>
    respond(z.array(ProjectSummarySchema), () => db.summarizeProjects(range)),

  overview: (scope: Scope) => within(OverviewSchema, scope.project, (p) => db.getOverview(p, scope)),
  points: (scope: Scope, filter: RequestFilter) =>
    within(PointsSchema, scope.project, (p) => db.getPoints(p, scope, filter)),
  timeline: (scope: Scope, filter: RequestFilter) =>
    within(TimelineSchema, scope.project, (p) => db.getTimeline(p, scope, filter)),
  routes: (scope: Scope) => within(z.array(RouteStatsSchema), scope.project, (p) => db.listRoutes(p, scope)),
  route: (project: string, id: string, range: Range) =>
    within(RouteDetailSchema, project, (p) => db.getRoute(p, id, range)),
  requests: (scope: Scope, search: RequestsSearch) =>
    within(RequestsPageSchema, scope.project, (p) => db.listRequests(p, scope, search)),
  trace: (project: string, id: string) => within(TraceDetailSchema, project, (p) => db.getTrace(p, id)),

  errors: (project: string, service: string) =>
    within(z.array(ErrorGroupSchema), project, (p) => errors.listErrors(p, service)),
  error: (project: string, fingerprint: string) =>
    within(ErrorDetailSchema, project, (p) => errors.getError(p, fingerprint)),
  setErrorStatus: (project: string, fingerprint: string, status: ErrorStatus) =>
    within(Done, project, (p) => errors.setErrorStatus(p, fingerprint, status)),

  deploys: (project: string, service: string) =>
    within(z.array(DeployDetailSchema), project, (p) => deploys.listDeploys(p, service)),
  deploy: (project: string, id: string) =>
    within(DeployDetailSchema, project, (p) => deploys.getDeploy(p, id)),

  alerts: (project: string) => within(z.array(AlertRuleSchema), project, alerts.listAlerts),
  previewAlert: (project: string, rule: AlertCondition) =>
    within(AlertPreviewSchema, project, (p) => alerts.evaluateRule(p, rule)),
  createAlert: (project: string, input: AlertInput) =>
    within(Done, project, (p) => alerts.createAlert(p, AlertInputSchema.parse(input))),
  toggleAlert: (project: string, id: string, enabled: boolean) =>
    within(Done, project, (p) => alerts.toggleAlert(p, id, enabled)),
  deleteAlert: (project: string, id: string) => within(Done, project, (p) => alerts.deleteAlert(p, id)),

  sampling: (project: string, policy: SamplingPolicy) =>
    within(SamplingResultSchema, project, (p) => db.simulateSampling(p, SamplingPolicySchema.parse(policy))),
}
