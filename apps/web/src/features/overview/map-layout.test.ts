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

/** Every corner of a path. */
function cornersOf(path: string) {
  const [start, ...turns] = path.match(/[MHV][^MHV]+/g)!
  const [x, y] = start!.slice(1).split(',').map(Number)
  const corners = [{ x: x!, y: y! }]
  for (const turn of turns) {
    const value = Number(turn.slice(1))
    corners.push({ ...corners.at(-1)!, [turn[0] === 'H' ? 'x' : 'y']: value })
  }
  return corners
}

test('a service stands left of the services it calls, and a line joins their facing sides', () => {
  const { at, calls } = place(['orders', 'gateway'], [['gateway', 'orders']])
  const [gateway, orders] = [at('gateway'), at('orders')]
  expect(gateway.x + gateway.width).toBeLessThan(orders.x)
  const corners = cornersOf(calls[0]!.path)
  expect(corners[0]).toEqual({ x: gateway.x + gateway.width, y: gateway.y + gateway.height / 2 })
  expect(corners.at(-1)).toEqual({ x: orders.x, y: orders.y + orders.height / 2 })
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
  const { path } = calls.find(({ to, from }) => from === 'gateway' && to === 'catalog')!
  const beside = cornersOf(path).filter(({ y }) => y < orders.y || y > orders.y + orders.height)
  expect(beside).toHaveLength(2)
  const [enter, leave] = beside
  expect(enter!.y).toBe(leave!.y)
  expect(enter!.x).toBeLessThan(orders.x)
  expect(leave!.x).toBeGreaterThan(orders.x + orders.width)
})

test('the lines of two callers turn at different places, so they can be told apart', () => {
  const { calls } = place(
    ['gateway', 'admin', 'orders', 'catalog'],
    [
      ['gateway', 'orders'],
      ['gateway', 'catalog'],
      ['admin', 'orders'],
      ['admin', 'catalog'],
    ],
  )
  const turnsOf = (caller: string) =>
    new Set(calls.filter(({ from }) => from === caller).map(({ path }) => cornersOf(path)[1]!.x))
  expect(turnsOf('gateway').size).toBe(1)
  expect(turnsOf('gateway')).not.toEqual(turnsOf('admin'))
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
  const [there, back] = calls.map(({ path }) => cornersOf(path))
  expect(there![0]).toEqual(back!.at(-1)!)
  expect(back![0]).toEqual(there!.at(-1)!)
})

test('a call to a service that is not on the map is left out', () => {
  expect(place(['gateway'], [['gateway', 'gone']]).calls).toEqual([])
})
