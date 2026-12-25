import {
  OverviewSchema,
  PointsSchema,
  RequestsPageSchema,
  RequestsQuerySchema,
  RouteDetailSchema,
  RouteStatsSchema,
  ScopeQuerySchema,
  ServiceMapSchema,
  TimelineQuerySchema,
  TimelineSchema,
  TraceDetailSchema,
} from '@vitthas/contracts'
import { listDeployments } from '@vitthas/postgres'
import { Elysia } from 'elysia'
import { z } from 'zod'
import type { Context } from '../context'
import { NotFoundError } from '../errors'
import { guards } from '../guards'
import { overviewOf } from '../queries/overview'
import { bucketsOf, pageOf, pointsOf, selectRequests } from '../queries/requests'
import { listRoutes, routeDetailOf } from '../queries/routes'
import { serviceMapOf } from '../queries/service-map'
import { traceOf } from '../queries/trace'
import { windowOf } from '../queries/window'

export const telemetry = (context: Context) => {
  const { clickhouse, postgres } = context
  return new Elysia({ name: 'telemetry', prefix: '/projects/:project' })
    .use(guards(context))
    .get(
      '/overview',
      { project: true, query: ScopeQuerySchema, response: OverviewSchema },
      ({ project, query }) => overviewOf(clickhouse, project.id, query),
    )
    .get(
      '/service-map',
      { project: true, query: ScopeQuerySchema.pick({ range: true }), response: ServiceMapSchema },
      ({ project, query }) => serviceMapOf(clickhouse, project.id, query.range),
    )
    .get(
      '/timeline',
      { project: true, query: TimelineQuerySchema, response: TimelineSchema },
      async ({ project, query }) => {
        const window = windowOf(query.range)
        const [buckets, deploys] = await Promise.all([
          selectRequests(clickhouse, project.id, query, window).then((rows) => bucketsOf(rows, window)),
          listDeployments(postgres, project.id, {
            ...window,
            services: query.service ? [query.service] : undefined,
          }),
        ])
        return { buckets, bucketMs: window.bucketMs, deploys: deploys.toReversed() }
      },
    )
    .get(
      '/points',
      { project: true, query: TimelineQuerySchema, response: PointsSchema },
      async ({ project, query }) =>
        pointsOf(await selectRequests(clickhouse, project.id, query, windowOf(query.range))),
    )
    .get(
      '/requests',
      { project: true, query: RequestsQuerySchema, response: RequestsPageSchema },
      async ({ project, query }) => {
        const { from, to } = windowOf(query.range)
        const window = { from: Math.max(from, query.from ?? from), to: Math.min(to, query.to ?? to) }
        return pageOf(await selectRequests(clickhouse, project.id, query, window), query)
      },
    )
    .get(
      '/routes',
      { project: true, query: ScopeQuerySchema, response: z.array(RouteStatsSchema) },
      ({ project, query }) => listRoutes(clickhouse, project.id, query),
    )
    .get(
      '/routes/:route',
      { project: true, query: ScopeQuerySchema.pick({ range: true }), response: RouteDetailSchema },
      async ({ project, params, query }) => {
        const detail = await routeDetailOf(clickhouse, project.id, params.route, query.range)
        if (!detail) throw new NotFoundError()
        return detail
      },
    )
    .get('/traces/:trace', { project: true, response: TraceDetailSchema }, async ({ project, params }) => {
      const trace = await traceOf(context, project.id, params.trace)
      if (!trace) throw new NotFoundError()
      return trace
    })
}
