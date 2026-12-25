import { expect, test } from 'bun:test'
import { routeOf } from './route'
import type { Span } from './span'

const entry = (attributes: Record<string, string>) =>
  ({ service: 'api', name: 'GET', layer: 'request', attributes }) as Span

test('uses http.route from the framework first', () =>
  expect(
    routeOf(entry({ 'http.request.method': 'get', 'http.route': '/users/:id', 'url.path': '/users/7' })),
  ).toMatchObject({
    method: 'GET',
    path: '/users/:id',
  }))

test.each([
  ['/users/42/orders', '/users/:id/orders'],
  ['/files/0197b1a0-0000-7000-8000-000000000001?x=1', '/files/:id'],
  ['/products/thai-silk-scarf', '/products/thai-silk-scarf'],
  ['/', '/'],
])('without http.route it guesses from the URL %s', (url, path) =>
  expect(routeOf(entry({ 'http.request.method': 'GET', 'url.path': url })).path).toBe(path),
)
