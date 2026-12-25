import { shortHash } from './fingerprint'
import type { Span } from './span'

export type Route = { id: string; method: string; path: string }

const VARIABLE_SEGMENT = /^(?:\d+|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}|(?=.*\d)[A-Za-z0-9_-]{16,})$/i

/** For frameworks that do not report the route, guess from the URL. Otherwise every id becomes its own route. */
const templatePath = (path: string) =>
  path
    .replace(/[?#].*$/, '')
    .split('/')
    .map((segment) => (VARIABLE_SEGMENT.test(segment) ? ':id' : segment))
    .join('/') || '/'

const nameOf = ({ attributes: a, layer, name }: Span): Omit<Route, 'id'> => {
  const operation = a['graphql.operation.name']
  const method = a['http.request.method']
  // Every GraphQL request has the same URL, so the operation is the route: `QUERY Feed`
  if (operation && layer !== 'job')
    return { method: (a['graphql.operation.type'] ?? 'query').toUpperCase(), path: operation }
  if (method && layer !== 'job') {
    const path = a['http.route'] ?? templatePath(a['url.path'] ?? '/')
    return { method: method.toUpperCase(), path }
  }
  return { method: 'JOB', path: a['messaging.destination.name'] ?? name }
}

/** A route is a method and path of one service. Its id stays the same across deploys. */
export function routeOf(entry: Span): Route {
  const { method, path } = nameOf(entry)
  return { id: shortHash([entry.service, method, path]), method, path }
}

export const routeLabel = ({ method, path }: Omit<Route, 'id'>) => `${method} ${path}`
