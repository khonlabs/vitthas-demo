import { type Query, queryOptions, skipToken } from '@tanstack/react-query'
import type { AlertCondition, Range, RequestFilter, SamplingPolicy } from '@vitthas/contracts'
import { type RequestsSearch, RequestsSearchSchema, type Scope } from '~/lib/search'
import { api } from './api'

/** แสดงข้อมูลเดิมระหว่างรอชุดใหม่เมื่อเปลี่ยนตัวกรอง แต่ไม่ข้ามไปใช้ของโปรเจกต์หรือองค์กรอื่น */
const keepWithin = (owner: string) => ({
  placeholderData: <T>(previous: T | undefined, query: Query<T> | undefined) =>
    query?.queryKey[1] === owner ? previous : undefined,
})

/** เหลือเฉพาะที่มีค่า ตัวกรองเดียวกันจึงได้ key เดียวกันเสมอ */
const filterOf = ({ q, status, route }: RequestFilter): RequestFilter => ({ q, status, route })

/** เท่ากับรอบที่ worker ประเมินกฎ */
const ALERTS_REFRESH_MS = 30_000

/** AI ใช้เวลาตั้งแต่ไม่กี่วินาทีถึงหลายนาที */
const EXPLANATION_POLL_MS = 2_000

/** key เป็น [ชนิด, โปรเจกต์หรือองค์กร, ...] จึง invalidate ทั้งกลุ่มหรือเฉพาะโปรเจกต์ได้ */
export const queries = {
  /** เปลี่ยนเมื่อเข้าหรือออกจากระบบเท่านั้น ซึ่งโหลดใหม่ทั้งหน้าอยู่แล้ว */
  session: () =>
    queryOptions({ queryKey: ['session'], queryFn: api.session, staleTime: Number.POSITIVE_INFINITY }),
  invitation: (token: string) =>
    queryOptions({ queryKey: ['invitation', token], queryFn: () => api.invitation(token) }),
  passwordReset: (token: string) =>
    queryOptions({ queryKey: ['password-reset', token], queryFn: () => api.passwordReset(token) }),

  organizations: () => queryOptions({ queryKey: ['organizations'], queryFn: api.organizations }),
  members: (organization: string) =>
    queryOptions({ queryKey: ['members', organization], queryFn: () => api.members(organization) }),
  invitations: (organization: string) =>
    queryOptions({ queryKey: ['invitations', organization], queryFn: () => api.invitations(organization) }),
  projectSummaries: (organization: string, range: Range) =>
    queryOptions({
      queryKey: ['project-summaries', organization, range],
      queryFn: () => api.projectSummaries(organization, range),
      ...keepWithin(organization),
    }),

  projects: () => queryOptions({ queryKey: ['projects'], queryFn: api.projects }),
  activity: (project: string) =>
    queryOptions({ queryKey: ['activity', project], queryFn: () => api.activity(project) }),
  connection: (project: string) =>
    queryOptions({ queryKey: ['connection', project], queryFn: () => api.connection(project) }),

  overview: (scope: Scope) =>
    queryOptions({
      queryKey: ['overview', scope.project, scope],
      queryFn: () => api.overview(scope),
      ...keepWithin(scope.project),
    }),
  insights: (scope: Scope) =>
    queryOptions({
      queryKey: ['insights', scope.project, scope],
      queryFn: () => api.insights(scope),
      ...keepWithin(scope.project),
    }),
  timeline: (scope: Scope, filter: RequestFilter = {}) =>
    queryOptions({
      queryKey: ['timeline', scope.project, scope, filterOf(filter)],
      queryFn: () => api.timeline(scope, filterOf(filter)),
      ...keepWithin(scope.project),
    }),
  points: (scope: Scope, filter: RequestFilter = {}) =>
    queryOptions({
      queryKey: ['points', scope.project, scope, filterOf(filter)],
      queryFn: () => api.points(scope, filterOf(filter)),
      ...keepWithin(scope.project),
    }),
  routes: (scope: Scope) =>
    queryOptions({
      queryKey: ['routes', scope.project, scope],
      queryFn: () => api.routes(scope),
      ...keepWithin(scope.project),
    }),
  route: (project: string, id: string, range: Range) =>
    queryOptions({
      queryKey: ['route', project, id, range],
      queryFn: () => api.route(project, id, range),
      ...keepWithin(project),
    }),
  requests: (scope: Scope, params: RequestsSearch) => {
    // search ของ route รวมตัวกรองร่วมมาด้วย เหลือเฉพาะของหน้านี้เพื่อให้ key ตรงกันทุกที่
    const search = RequestsSearchSchema.parse(params)
    return queryOptions({
      queryKey: ['requests', scope.project, scope, search],
      queryFn: () => api.requests(scope, search),
      ...keepWithin(scope.project),
    })
  },
  trace: (project: string, id: string) =>
    queryOptions({ queryKey: ['trace', project, id], queryFn: () => api.trace(project, id) }),

  errors: (project: string, service = 'all') =>
    queryOptions({
      queryKey: ['errors', project, 'list', service],
      queryFn: () => api.errors(project, service),
      ...keepWithin(project),
    }),
  error: (project: string, fingerprint: string) =>
    queryOptions({
      queryKey: ['errors', project, 'detail', fingerprint],
      queryFn: () => api.error(project, fingerprint),
    }),

  issues: (project: string, service = 'all') =>
    queryOptions({
      queryKey: ['issues', project, 'list', service],
      queryFn: () => api.issues(project, service),
      ...keepWithin(project),
    }),
  issue: (project: string, id: string) =>
    queryOptions({ queryKey: ['issues', project, 'detail', id], queryFn: () => api.issue(project, id) }),
  explanation: (project: string, issue: string) =>
    queryOptions({
      queryKey: ['explanation', project, issue],
      queryFn: () => api.explanation(project, issue),
      refetchInterval: ({ state }) => state.data?.attempt?.status === 'pending' && EXPLANATION_POLL_MS,
      throwOnError: false,
    }),

  deploys: (project: string, service = 'all') =>
    queryOptions({
      queryKey: ['deploys', project, 'list', service],
      queryFn: () => api.deploys(project, service),
      ...keepWithin(project),
    }),
  deploy: (project: string, id: string) =>
    queryOptions({ queryKey: ['deploys', project, 'detail', id], queryFn: () => api.deploy(project, id) }),

  alerts: (project: string) =>
    queryOptions({
      queryKey: ['alerts', project, 'list'],
      queryFn: () => api.alerts(project),
      refetchInterval: ALERTS_REFRESH_MS,
    }),
  firingAlerts: (project: string) =>
    queryOptions({
      queryKey: ['alerts', project, 'firing'],
      queryFn: () => api.firingAlerts(project),
      refetchInterval: ALERTS_REFRESH_MS,
    }),
  alertChannels: (project: string) =>
    queryOptions({ queryKey: ['alerts', project, 'channels'], queryFn: () => api.alertChannels(project) }),
  /** ไม่มีเงื่อนไขเมื่อฟอร์มยังกรอกไม่ครบ */
  alertPreview: (project: string, condition: AlertCondition | undefined) =>
    queryOptions({
      queryKey: ['alert-preview', project, condition],
      queryFn: condition ? () => api.previewAlert(project, condition) : skipToken,
      ...keepWithin(project),
    }),
  samplingPolicy: (project: string) =>
    queryOptions({ queryKey: ['sampling-policy', project], queryFn: () => api.samplingPolicy(project) }),
  samplingPreview: (project: string, policy: SamplingPolicy) =>
    queryOptions({
      queryKey: ['sampling-preview', project, policy],
      queryFn: () => api.previewSampling(project, policy),
      ...keepWithin(project),
    }),

  emailSettings: () => queryOptions({ queryKey: ['email-settings'], queryFn: api.emailSettings }),
  aiSetting: (organization: string) =>
    queryOptions({ queryKey: ['ai-setting', organization], queryFn: () => api.aiSetting(organization) }),
}
