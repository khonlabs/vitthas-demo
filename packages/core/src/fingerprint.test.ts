import { describe, expect, test } from 'bun:test'
import { fingerprintOf } from './fingerprint'
import { normalizeMessage } from './message'
import { parseStack } from './stack'

const trace = (line: number, root = '/srv/app') => `TypeError: Cannot read properties of undefined
    at OrdersService.create (${root}/src/orders/orders.service.ts:${line}:17)
    at async OrdersController.create (${root}/src/orders/orders.controller.ts:22:12)
    at Layer.handle (${root}/node_modules/express/lib/router/layer.js:95:5)
    at node:internal/process/task_queues:95:5`

describe('normalizeMessage', () => {
  test.each([
    ['Payment ch_3Nk8s2 declined after 1200ms', 'Payment <id> declined after <num>ms'],
    ['connect ECONNREFUSED 10.0.0.12:5432', 'connect ECONNREFUSED <ip>'],
    ['User 0197b1a0-0000-7000-8000-000000000001 not found', 'User <uuid> not found'],
    ['Duplicate email somchai@example.com', 'Duplicate email <email>'],
    ['column "user_name" does not exist', 'column "user_name" does not exist'],
    ['timeout of 3.5s exceeded', 'timeout of <num>s exceeded'],
  ])('%s', (raw, normalized) => expect(normalizeMessage(raw)).toBe(normalized))
})

describe('fingerprintOf', () => {
  const of = (message: string, stack: string) => fingerprintOf('TypeError', message, parseStack(stack))

  test('ต่างแค่ค่าในข้อความ เลขบรรทัด หรือที่ติดตั้งแอป ถือเป็นปัญหาเดียวกัน', () =>
    expect(of('order 1 failed', trace(41))).toBe(of('order 2 failed', trace(58, '/home/ci/build'))))

  test('เกิดคนละฟังก์ชันถือเป็นคนละปัญหา', () =>
    expect(of('order 1 failed', trace(41))).not.toBe(
      of('order 1 failed', trace(41).replaceAll('create', 'cancel')),
    ))
})

test('parseStack แยกโค้ดของแอปออกจาก library', () => {
  const frames = parseStack(trace(41))
  expect(frames.map((f) => [f.fn, f.file, f.inApp])).toEqual([
    ['OrdersService.create', 'src/orders/orders.service.ts', true],
    ['OrdersController.create', 'src/orders/orders.controller.ts', true],
    ['Layer.handle', 'express/lib/router/layer.js', false],
    ['<anonymous>', 'node:internal/process/task_queues', false],
  ])
})

test('แอปที่ไม่มีโฟลเดอร์ src ตัดเหลือโฟลเดอร์สุดท้าย', () =>
  expect(parseStack('    at main (file:///home/dev/shop/server.js:3:1)')[0]).toEqual({
    fn: 'main',
    file: 'shop/server.js',
    line: 3,
    inApp: true,
  }))
