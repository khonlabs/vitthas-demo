import { expect, test } from 'bun:test'
import { layoutMap, type PlacedService } from './map-layout'

const CARD = { width: 240, height: 100 }
const place = (ids: string[], calls: [string, string][]) => {
  const map = layoutMap(
    ids.map((id) => ({ id, ...CARD })),
    calls.map(([from, to]) => ({ from, to })),
  )
  const at = (id: string) => map.services.find((service) => service.id === id)!
  return { ...map, at }
}
const overlap = (a: PlacedService, b: PlacedService) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** Every point a path goes through, without the control points of its curves. */
const stopsOf = (path: string) =>
  [...path.matchAll(/[ML]([\d.-]+),([\d.-]+)|C\S+ \S+ ([\d.-]+),([\d.-]+)/g)].map((match) => ({
    x: Number(match[1] ?? match[3]),
    y: Number(match[2] ?? match[4]),
  }))

test('a service stands left of the services it calls, and a line joins their facing sides', () => {
  const { at, calls } = place(['orders', 'gateway'], [['gateway', 'orders']])
  const [gateway, orders] = [at('gateway'), at('orders')]
  expect(gateway.x + gateway.width).toBeLessThan(orders.x)
  expect(stopsOf(calls[0]!.path)).toEqual([
    { x: gateway.x + gateway.width, y: gateway.y + gateway.height / 2 },
    { x: orders.x, y: orders.y + orders.height / 2 },
  ])
})

test('cards never cover each other, also when some services call nobody', () => {
  const { services, width, height } = place(
    ['gateway', 'orders', 'catalog', 'worker', 'mailer'],
    [
      ['gateway', 'orders'],
      ['gateway', 'catalog'],
    ],
  )
  for (const [index, service] of services.entries()) {
    expect(services.slice(index + 1).some((other) => overlap(service, other))).toBe(false)
    expect(service.x).toBeGreaterThanOrEqual(0)
    expect(service.x + service.width).toBeLessThanOrEqual(width)
    expect(service.y + service.height).toBeLessThanOrEqual(height)
  }
})

test('a call that skips a column passes next to the card there, not behind it', () => {
  const { at, calls } = place(
    ['gateway', 'orders', 'catalog'],
    [
      ['gateway', 'orders'],
      ['orders', 'catalog'],
      ['gateway', 'catalog'],
    ],
  )
  const orders = at('orders')
  const [enter, leave] = stopsOf(
    calls.find(({ to, from }) => from === 'gateway' && to === 'catalog')!.path,
  ).slice(1, -1)
  expect([enter!.x, leave!.x]).toEqual([orders.x, orders.x + orders.width])
  expect(enter!.y === leave!.y && (enter!.y < orders.y || enter!.y > orders.y + orders.height)).toBe(true)
})

test('services that call each other are both placed and joined both ways', () => {
  const { calls } = place(
    ['a', 'b'],
    [
      ['a', 'b'],
      ['b', 'a'],
    ],
  )
  expect(calls).toHaveLength(2)
  expect(stopsOf(calls[0]!.path)).toEqual(stopsOf(calls[1]!.path).toReversed())
})

test('a call to a service that is not on the map is left out', () => {
  expect(place(['gateway'], [['gateway', 'gone']]).calls).toEqual([])
})
