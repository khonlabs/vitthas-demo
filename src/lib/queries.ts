import { keepPreviousData, queryOptions } from '@tanstack/react-query'
import type { Range, RequestsSearch, SamplingPolicy, Scope } from '~/schemas'
import { api } from './api'

const keep = { placeholderData: keepPreviousData } as const

export const queries = {
  overview: (scope: Scope) => queryOptions({ queryKey: ['overview', scope], queryFn: () => api.overview(scope), ...keep }),
  routes: (scope: Scope) => queryOptions({ queryKey: ['routes', scope], queryFn: () => api.routes(scope), ...keep }),
  route: (id: string, range: Range) =>
    queryOptions({ queryKey: ['route', id, range], queryFn: () => api.route(id, range) }),
  requests: (scope: Scope, search: RequestsSearch) =>
    queryOptions({ queryKey: ['requests', scope, search], queryFn: () => api.requests(scope, search), ...keep }),
  trace: (id: string) => queryOptions({ queryKey: ['trace', id], queryFn: () => api.trace(id) }),
  errors: (service: Scope['service']) =>
    queryOptions({ queryKey: ['errors', 'list', service], queryFn: () => api.errors(service), ...keep }),
  error: (fp: string) => queryOptions({ queryKey: ['errors', 'detail', fp], queryFn: () => api.error(fp) }),
  deploys: (service: Scope['service']) =>
    queryOptions({ queryKey: ['deploys', 'list', service], queryFn: () => api.deploys(service), ...keep }),
  deploy: (id: string) => queryOptions({ queryKey: ['deploys', 'detail', id], queryFn: () => api.deploy(id) }),
  alerts: () => queryOptions({ queryKey: ['alerts'], queryFn: api.alerts }),
  sampling: (policy: SamplingPolicy) =>
    queryOptions({ queryKey: ['sampling', policy], queryFn: () => api.sampling(policy), ...keep }),
}
