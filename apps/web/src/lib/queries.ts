import { type Query, queryOptions, skipToken } from '@tanstack/react-query'
import type {
  AlertCondition,
  HealthCheckSettings,
  Range,
  RequestFilter,
  SamplingPolicy,
} from '@vitthas/contracts'
import { type RequestsSearch, RequestsSearchSchema, type Scope } from '~/lib/search'
import { api } from './api'

/** Keeps showing the current data when a filter changes, but never data from another project or organization */
const keepWithin = (owner: string) => ({
  placeholderData: <T>(previous: T | undefined, query: Query<T> | undefined) =>
    query?.queryKey[1] === owner ? previous : undefined,
})

/** Keeps only fields with a value, so the same filter always gives the same key */
const filterOf = ({ q, status, route }: RequestFilter): RequestFilter => ({ q, status, route })

/** Same interval as the worker evaluates rules */
const ALERTS_REFRESH_MS = 30_000

/** AI takes from a few seconds to several minutes */
const EXPLANATION_POLL_MS = 2_000

/** Keys are [type, project or organization, ...], so a whole group or a single project can be invalidated */
export const queries = {
  /** Changes only on sign in or sign out, which reload the whole page anyway */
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
  serviceMap: ({ project, range }: Pick<Scope, 'project' | 'range'>) =>
    queryOptions({
      queryKey: ['service-map', project, range],
      queryFn: () => api.serviceMap(project, range),
      ...keepWithin(project),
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
    // The route's search includes shared filters. Keep only this page's own, so the key is the same everywhere.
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
  /** No condition while the form is still incomplete */
  alertPreview: (project: string, condition: AlertCondition | undefined) =>
    queryOptions({
      queryKey: ['alert-preview', project, condition],
      queryFn: condition ? () => api.previewAlert(project, condition) : skipToken,
      ...keepWithin(project),
    }),
  healthCheckSettings: (project: string) =>
    queryOptions({
      queryKey: ['health-check-settings', project],
      queryFn: () => api.healthCheckSettings(project),
    }),
  /** Without settings, such as while a path is half typed, the last answer stays */
  healthCheckPreview: (project: string, settings: HealthCheckSettings | undefined) =>
    queryOptions({
      queryKey: ['health-check-preview', project, settings],
      queryFn: settings ? () => api.previewHealthChecks(project, settings) : skipToken,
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
