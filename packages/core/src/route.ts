import { shortHash } from './fingerprint'
import type { Span } from './span'

export type Route = { id: string; method: string; path: string }

const VARIABLE_SEGMENT = /^(?:\d+|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}|(?=.*\d)[A-Za-z0-9_-]{16,})$/i

/** เฟรมเวิร์กที่ไม่บอก route ให้เดาจาก URL จริง ไม่อย่างนั้นแต่ละ id จะกลายเป็นคนละ route */
const templatePath = (path: string) =>
  path
    .replace(/[?#].*$/, '')
    .split('/')
    .map((segment) => (VARIABLE_SEGMENT.test(segment) ? ':id' : segment))
    .join('/') || '/'

const nameOf = ({ attributes: a, layer, name }: Span): Omit<Route, 'id'> => {
  const method = a['http.request.method']
  if (method && layer !== 'job') {
    const path = a['http.route'] ?? templatePath(a['url.path'] ?? '/')
    return { method: method.toUpperCase(), path }
  }
  return { method: 'JOB', path: a['messaging.destination.name'] ?? name }
}

/** route หนึ่งคือ method และ path ของบริการหนึ่ง รหัสคงเดิมข้าม deploy */
export function routeOf(entry: Span): Route {
  const { method, path } = nameOf(entry)
  return { id: shortHash([entry.service, method, path]), method, path }
}

export const routeLabel = ({ method, path }: Omit<Route, 'id'>) => `${method} ${path}`
