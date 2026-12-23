import { keepPreviousData, queryOptions } from '@tanstack/react-query'
import {
  type AlertCondition,
  type Range,
  type RequestsSearch,
  RequestsSearchSchema,
  type SamplingPolicy,
  type Scope,
} from '~/schemas'
import { api } from './api'

/** แสดงข้อมูลเดิมระหว่างรอชุดใหม่เมื่อเปลี่ยนตัวกรอง */
const keep = { placeholderData: keepPreviousData } as const

/** key ทุกตัวของข้อมูลในโปรเจคขึ้นต้นด้วยชนิด เพื่อ invalidate ทั้งกลุ่มได้ */
export const queries = {
  /** รายชื่อโปรเจค บริการ และ route เปลี่ยนน้อยมาก โหลดครั้งเดียวที่ root */
  projects: () =>
    queryOptions({ queryKey: ['projects'], queryFn: api.projects, staleTime: Number.POSITIVE_INFINITY }),
  projectSummaries: (range: Range) =>
    queryOptions({
      queryKey: ['project-summaries', range],
      queryFn: () => api.projectSummaries(range),
      ...keep,
    }),

  overview: (scope: Scope) =>
    queryOptions({ queryKey: ['overview', scope], queryFn: () => api.overview(scope), ...keep }),
  timeline: (scope: Scope, routeId?: string) =>
    queryOptions({
      queryKey: ['timeline', scope, routeId],
      queryFn: () => api.timeline(scope, routeId),
      ...keep,
    }),
  points: (scope: Scope, routeId?: string) =>
    queryOptions({
      queryKey: ['points', scope, routeId],
      queryFn: () => api.points(scope, routeId),
      ...keep,
    }),
  routes: (scope: Scope) =>
    queryOptions({ queryKey: ['routes', scope], queryFn: () => api.routes(scope), ...keep }),
  route: (project: string, id: string, range: Range) =>
    queryOptions({
      queryKey: ['route', project, id, range],
      queryFn: () => api.route(project, id, range),
      ...keep,
    }),
  requests: (scope: Scope, params: RequestsSearch) => {
    // search ของ route รวมตัวกรองร่วมมาด้วย เหลือเฉพาะของหน้านี้เพื่อให้ key ตรงกันทุกที่
    const search = RequestsSearchSchema.parse(params)
    return queryOptions({
      queryKey: ['requests', scope, search],
      queryFn: () => api.requests(scope, search),
      ...keep,
    })
  },
  trace: (project: string, id: string) =>
    queryOptions({ queryKey: ['trace', project, id], queryFn: () => api.trace(project, id) }),

  errors: (project: string, service = 'all') =>
    queryOptions({
      queryKey: ['errors', project, 'list', service],
      queryFn: () => api.errors(project, service),
      ...keep,
    }),
  error: (project: string, fingerprint: string) =>
    queryOptions({
      queryKey: ['errors', project, 'detail', fingerprint],
      queryFn: () => api.error(project, fingerprint),
    }),

  deploys: (project: string, service = 'all') =>
    queryOptions({
      queryKey: ['deploys', project, 'list', service],
      queryFn: () => api.deploys(project, service),
      ...keep,
    }),
  deploy: (project: string, id: string) =>
    queryOptions({ queryKey: ['deploys', project, 'detail', id], queryFn: () => api.deploy(project, id) }),

  alerts: (project: string) =>
    queryOptions({ queryKey: ['alerts', project], queryFn: () => api.alerts(project) }),
  alertPreview: (project: string, rule: AlertCondition) =>
    queryOptions({
      queryKey: ['alert-preview', project, rule],
      queryFn: () => api.previewAlert(project, rule),
      ...keep,
    }),
  sampling: (project: string, policy: SamplingPolicy) =>
    queryOptions({
      queryKey: ['sampling', project, policy],
      queryFn: () => api.sampling(project, policy),
      ...keep,
    }),
}
