import { notFound } from '@tanstack/react-router'
import { z } from 'zod'
import * as db from '~/mocks/db'
import {
  AlertInputSchema, AlertRuleSchema, DeployDetailSchema, ErrorDetailSchema, ErrorGroupSchema, OverviewSchema,
  RequestsPageSchema, RouteDetailSchema, RouteStatsSchema, SamplingPolicySchema, SamplingResultSchema, TraceDetailSchema,
  type AlertInput, type ErrorStatus, type Range, type RequestsSearch, type SamplingPolicy, type Scope,
} from '~/schemas'

/**
 * จุดเดียวที่หน้าจอคุยกับข้อมูล เมื่อมี Query API แล้วให้เปลี่ยนไส้ในเป็น fetch()
 * โดยคง schema เดิมไว้ หน้าจอจะไม่ต้องแก้
 */
async function respond<S extends z.ZodType>(schema: S, read: () => unknown): Promise<z.output<S>> {
  await new Promise((r) => setTimeout(r, 120))
  const data = read()
  if (data === null) throw notFound()
  return schema.parse(data)
}

export const api = {
  overview: (scope: Scope) => respond(OverviewSchema, () => db.getOverview(scope)),
  routes: (scope: Scope) => respond(z.array(RouteStatsSchema), () => db.listRoutes(scope)),
  route: (id: string, range: Range) => respond(RouteDetailSchema, () => db.getRoute(id, range)),
  requests: (scope: Scope, search: RequestsSearch) => respond(RequestsPageSchema, () => db.listRequests(scope, search)),
  trace: (id: string) => respond(TraceDetailSchema, () => db.getTrace(id)),
  errors: (service: Scope['service']) => respond(z.array(ErrorGroupSchema), () => db.listErrors(service)),
  error: (fingerprint: string) => respond(ErrorDetailSchema, () => db.getError(fingerprint)),
  setErrorStatus: (fingerprint: string, status: ErrorStatus) =>
    respond(z.undefined(), () => db.setErrorStatus(fingerprint, status)),
  deploys: (service: Scope['service']) => respond(z.array(DeployDetailSchema), () => db.listDeploys(service)),
  deploy: (id: string) => respond(DeployDetailSchema, () => db.getDeploy(id)),
  alerts: () => respond(z.array(AlertRuleSchema), () => db.listAlerts()),
  createAlert: (input: AlertInput) => respond(z.undefined(), () => db.createAlert(AlertInputSchema.parse(input))),
  toggleAlert: (id: string, enabled: boolean) => respond(z.undefined(), () => db.toggleAlert(id, enabled)),
  deleteAlert: (id: string) => respond(z.undefined(), () => db.deleteAlert(id)),
  sampling: (policy: SamplingPolicy) =>
    respond(SamplingResultSchema, () => db.simulateSampling(SamplingPolicySchema.parse(policy))),
}
