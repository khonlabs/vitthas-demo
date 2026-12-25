import { describe, expect, test } from 'bun:test'
import { fingerprintOf, groupingOf } from './fingerprint'
import { normalizeMessage } from './message'
import { parseStack } from './stack'

describe('normalizeMessage', () => {
  test.each([
    ['Payment ch_3Nk8s2 declined after 1200ms', 'Payment <id> declined after <num>ms'],
    ['Bank returned 503 for ref_fjhdrg', 'Bank returned <num> for <id>'],
    ['connect ECONNREFUSED 10.0.0.12:5432', 'connect ECONNREFUSED <ip>:5432'],
    ['User 0197b1a0-0000-7000-8000-000000000001 not found', 'User <uuid> not found'],
    ['Duplicate email somchai@example.com', 'Duplicate email <email>'],
    ['User "somchai" is not active', 'User <text> is not active'],
    ["ENOENT: no such file, open './uploads/a.png'", 'ENOENT: no such file, open <text>'],
    [
      'Unexpected token \'<\', "<html><bod"... is not valid JSON',
      'Unexpected token <text>, <text> is not valid JSON',
    ],
    ['Room taken from 2026-12-25 to 2026-12-28T10:00:00Z', 'Room taken from <date> to <date>'],
    [
      'GET https://api.example/v2/hotels/88?lang=th failed',
      'GET https://api.example/v2/hotels/<num><query> failed',
    ],
    ['Balance is ฿1,250.00', 'Balance is ฿<num>'],
    ['timeout of 3.5s exceeded', 'timeout of <num>s exceeded'],
  ])('%s', (raw, normalized) => expect(normalizeMessage(raw)).toBe(normalized))

  test.each([
    ['column "user_name" does not exist'],
    ['duplicate key value violates unique constraint "users_email_key"'],
    ["Cannot read properties of undefined (reading 'discountRate')"],
    ["undefined is not an object (evaluating 'coupon.discountRate')"],
    ['The "path" argument must be of type string'],
    ["can't refresh access_token, user hasn't signed in with oauth2"],
    ['[{ "path": ["guests", "age"], "message": "Required" }]'],
  ])('keeps names that come from the code: %s', (message) => expect(normalizeMessage(message)).toBe(message))
})

describe('groupingOf', () => {
  const at = (...frames: string[]) => parseStack(frames.map((frame) => `    at ${frame}`).join('\n'))
  const of = (
    stack: ReturnType<typeof at>,
    message = 'order 1 failed',
    route = 'POST /orders',
    type = 'TypeError',
  ) => fingerprintOf('shop', groupingOf({ type, message, stack, route }))

  const create = 'OrdersService.create (/srv/app/src/orders/orders.service.ts:41:17)'

  test('differing only in message values, line numbers, install path or caller is the same issue', () => {
    const original = of(
      at(create, 'OrdersController.create (/srv/app/src/orders/orders.controller.ts:22:12)'),
    )
    const moved = of(
      at(
        'async OrdersService.create (file:///home/ci/build/dist/orders/orders.service.js:58:9)',
        'async CheckoutJob.run (file:///home/ci/build/dist/jobs/checkout.js:7:3)',
      ),
      'order 2 failed',
      'JOB checkout',
    )
    expect(moved).toBe(original)
  })

  test('different functions or different services are different issues', () => {
    const cancel = 'OrdersService.cancel (/srv/app/src/orders/orders.service.ts:41:17)'
    expect(of(at(cancel))).not.toBe(of(at(create)))
    const grouping = groupingOf({ type: 'Error', message: 'x', stack: at(create), route: null })
    expect(fingerprintOf('shop', grouping)).not.toBe(fingerprintOf('billing', grouping))
  })

  test('errors in shared code are split by caller', () => {
    const request = 'request (/srv/app/src/lib/http.ts:9:11)'
    const { place } = groupingOf({ type: 'HttpError', message: '', stack: at(request, create), route: null })
    expect(place).toEqual(['request @ lib/http', 'OrdersService.create @ orders/orders.service'])
  })

  test('code without a function name is split by route instead', () => {
    const anonymous = at(
      '/srv/app/src/main.ts:12:9',
      'Layer.handle (/srv/app/node_modules/router/layer.js:95:5)',
    )
    expect(of(anonymous, 'x', 'GET /a')).not.toBe(of(anonymous, 'x', 'GET /b'))
  })

  test('one dependency going down is one issue whichever code calls it, but another port is another dependency', () => {
    const refused = (address: string, frame: string) => of(at(frame), `connect ECONNREFUSED ${address}`)
    const list = 'OrdersService.list (/srv/app/src/orders/orders.service.ts:9:1)'
    expect(refused('10.0.3.11:6379', create)).toBe(refused('10.0.3.14:6379', list))
    expect(refused('10.0.3.11:6379', create)).not.toBe(refused('10.0.3.11:5432', create))
  })

  test('reading broken JSON in one place is one issue, even with different messages', () => {
    const parse = (message: string) => of(at(create), message, 'POST /orders', 'SyntaxError')
    expect(parse('Unexpected end of JSON input')).toBe(
      parse('Unexpected token \'<\', "<html>" is not valid JSON'),
    )
    // Bun drops a function from the stack when calling JSON.parse is its last line, so only the route is left
    const onBun = (message: string) =>
      of(parseStack('    at <parse> (:0)\n    at parse (unknown)'), message, 'POST /orders', 'SyntaxError')
    expect(onBun('JSON Parse error: Unexpected EOF')).toBe(
      onBun('JSON Parse error: Unexpected identifier "theme"'),
    )
  })

  test('a new build where the bundler changed the hash in the file name is still the same issue', () => {
    const chunk = (hash: string) => of(at(`listOrders (/app/dist/server/orders-${hash}.js:3:1)`))
    expect(chunk('Dk3f_9aZ')).toBe(chunk('BxQ81mPt'))
  })
})

describe('parseStack', () => {
  test('tells app code apart from libraries', () => {
    const frames = parseStack(`TypeError: Cannot read properties of undefined
    at OrdersService.create [as handler] (/srv/app/src/orders/orders.service.ts:41:17)
    at async file:///srv/app/dist/main.js:31:12
    at Layer.handle (/srv/app/node_modules/express/lib/router/layer.js:95:5)
    at Elysia.handle (node_modules/elysia/dist/index.mjs:1043:7)
    at Array.map (<anonymous>)
    at async node:internal/process/task_queues:95:5`)
    expect(frames.map((f) => [f.fn, f.file, f.inApp])).toEqual([
      ['OrdersService.create', 'src/orders/orders.service.ts', true],
      ['<anonymous>', 'dist/main.js', true],
      ['Layer.handle', 'express/lib/router/layer.js', false],
      ['Elysia.handle', 'elysia/dist/index.mjs', false],
      ['<anonymous>', 'node:internal/process/task_queues', false],
    ])
  })

  test('an app without a src folder keeps only the last folder', () =>
    expect(parseStack('    at main (file:///home/dev/shop/server.js:3:1)')[0]).toEqual({
      fn: 'main',
      file: 'shop/server.js',
      line: 3,
      inApp: true,
    }))
})
