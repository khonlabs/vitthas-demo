import { adapter, raise } from '../adapters'
import type { Rng } from '../random'
import { around } from '../random'
import { app, bangkok, type ErrorDef, lib, type Node, type ProjectDef, type RouteDef } from './types'

const ERRORS = {
  coupon: {
    type: 'TypeError',
    message: () => "Cannot read properties of undefined (reading 'discountRate')",
    stack: [
      app('PricingService.applyCoupon', 'src/pricing/pricing.service.ts', 48),
      app('PricingService.quote', 'src/pricing/pricing.service.ts', 27),
      app('OrdersService.create', 'src/orders/orders.service.ts', 63),
      app('OrdersController.create', 'src/orders/orders.controller.ts', 31),
      lib(
        'RouterExecutionContext.handler',
        'node_modules/@nestjs/core/router/router-execution-context.js',
        46,
      ),
    ],
  },
  payment: {
    type: 'PaymentTimeoutError',
    message: (r) =>
      `Payment provider did not respond within 3000ms (charge ch_${Math.floor(r() * 1e9).toString(36)})`,
    stack: [
      app('PaymentsClient.charge', 'src/payments/payments.client.ts', 72),
      app('OrdersService.create', 'src/orders/orders.service.ts', 71),
      app('OrdersController.create', 'src/orders/orders.controller.ts', 31),
      lib(
        'RouterExecutionContext.handler',
        'node_modules/@nestjs/core/router/router-execution-context.js',
        46,
      ),
    ],
  },
  deadlock: {
    type: 'QueryFailedError',
    message: (r) => `deadlock detected while updating order ${10000 + Math.floor(r() * 9000)}`,
    stack: [
      lib('PostgresQueryRunner.query', 'node_modules/typeorm/driver/postgres/PostgresQueryRunner.js', 219),
      app('OrdersRepository.markCancelled', 'src/orders/orders.repository.ts', 94),
      app('OrdersService.cancel', 'src/orders/orders.service.ts', 118),
      app('OrdersController.cancel', 'src/orders/orders.controller.ts', 52),
    ],
  },
  shard: {
    type: 'ResponseError',
    message: (r) => `search_phase_execution_exception: shard ${Math.floor(r() * 5)} failed`,
    stack: [
      lib('SniffingTransport.request', 'node_modules/@elastic/transport/lib/Transport.js', 479),
      app('SearchService.query', 'src/search/search.service.ts', 38),
      app('searchHandler', 'src/routes/search.ts', 17),
    ],
  },
  redis: {
    type: 'Error',
    message: (r) => `connect ECONNREFUSED 10.0.3.${10 + Math.floor(r() * 6)}:6379`,
    stack: [
      lib('TCPConnectWrap.afterConnect', 'node:net', 1637),
      app('InventoryCache.acquireLock', 'src/inventory/inventory.cache.ts', 22),
      app('InventoryProcessor.process', 'src/jobs/inventory.processor.ts', 35),
    ],
  },
  smtp: {
    type: 'SmtpError',
    message: (r) => `550 mailbox unavailable: user${Math.floor(r() * 9000)}@example.com`,
    stack: [
      lib('SMTPConnection._formatError', 'node_modules/nodemailer/lib/smtp-connection/index.js', 798),
      app('MailerService.send', 'src/mailer/mailer.service.ts', 41),
      app('ReceiptProcessor.process', 'src/jobs/receipt.processor.ts', 29),
    ],
  },
} satisfies Record<string, ErrorDef>

const REDIS_OUTAGE = [bangkok('2026-12-23T13:20:00'), bangkok('2026-12-23T14:05:00')] as const

const gw = adapter('gateway', 'express')
const cat = adapter('catalog-api', 'fastify')
const ord = adapter('orders-api', 'nestjs')
const job = adapter('worker', 'nestjs', { request: 'BullMQ job', handler: '@Processor' })

const viaGateway = (r: Rng, name: string, upstream: string, inner: Node, status: number) => ({
  status,
  root: gw.request(name, around(r, 0.8), [
    gw.middleware('helmet', around(r, 0.3)),
    gw.middleware('rateLimit', around(r, 1.1)),
    gw.guard('requireSession', around(r, 2.4)),
    gw.handler('proxyHandler', around(r, 0.7), [gw.external(`HTTP ${upstream}`, around(r, 2.6), [inner])]),
  ]),
})

const fastify = (r: Rng, name: string, handler: Node) =>
  cat.request(name, around(r, 0.5), [
    cat.middleware('requestContext', around(r, 0.3)),
    cat.guard('verifyServiceToken', around(r, 0.9)),
    cat.pipe('validateQuerystring', around(r, 0.4)),
    handler,
  ])

const nest = (r: Rng, name: string, handler: Node | null, pipeSelf = around(r, 1.2)) =>
  ord.request(name, around(r, 0.9), [
    ord.middleware('LoggerMiddleware', around(r, 0.3)),
    ord.guard('JwtAuthGuard', around(r, 2.1)),
    ord.guard('RolesGuard', around(r, 0.5)),
    ord.interceptor('TimingInterceptor', around(r, 0.4)),
    ord.pipe('ValidationPipe', pipeSelf),
    ...(handler ? [handler] : []),
  ])

const routes: RouteDef[] = [
  {
    id: 'get-products',
    method: 'GET',
    path: '/products',
    service: 'catalog-api',
    via: ['gateway', 'catalog-api'],
    weight: 20,
    build: ({ label, r }) => {
      return viaGateway(
        r,
        label,
        'catalog-api',
        fastify(
          r,
          label,
          cat.handler('listProducts', around(r, 1.5), [
            cat.provider('ProductService.list', around(r, 3), [
              cat.sql('SELECT * FROM products WHERE active = true LIMIT $1 OFFSET $2', around(r, 14, 0.45)),
              cat.sql('SELECT count(*) FROM products WHERE active = true', around(r, 6)),
            ]),
          ]),
        ),
        200,
      )
    },
  },
  {
    id: 'get-product',
    method: 'GET',
    path: '/products/:id',
    service: 'catalog-api',
    via: ['gateway', 'catalog-api'],
    weight: 16,
    build: ({ label, r }) => {
      const missing = r() < 0.02
      return viaGateway(
        r,
        label,
        'catalog-api',
        fastify(
          r,
          label,
          cat.handler('getProduct', around(r, 0.8), [
            cat.provider('ProductService.byId', around(r, 1.2), [
              cat.sql('SELECT * FROM products WHERE id = $1', around(r, 4)),
              ...(missing
                ? []
                : [cat.sql('SELECT * FROM product_images WHERE product_id = $1', around(r, 5))]),
            ]),
          ]),
        ),
        missing ? 404 : 200,
      )
    },
  },
  {
    id: 'get-search',
    method: 'GET',
    path: '/search',
    service: 'catalog-api',
    via: ['gateway', 'catalog-api'],
    weight: 12,
    build: ({ label, r, after }) => {
      const cached = after('catalog-api-3-2-1')
      const fail = !cached && r() < 0.03
      const search = cat.external(
        'POST elasticsearch/products/_search',
        around(r, cached ? 58 : 165, 0.4),
        [],
        fail ? { error: raise(ERRORS.shard, r) } : {},
      )
      return viaGateway(
        r,
        label,
        'catalog-api',
        fastify(
          r,
          label,
          cat.handler('searchHandler', around(r, 1.4), [
            cat.provider('SearchService.query', around(r, 5), [search]),
          ]),
        ),
        fail ? 500 : 200,
      )
    },
  },
  {
    id: 'get-me',
    method: 'GET',
    path: '/me',
    service: 'gateway',
    via: ['gateway'],
    weight: 10,
    build: ({ label, r }) => {
      const expired = r() < 0.05
      return {
        status: expired ? 401 : 200,
        root: gw.request(label, around(r, 0.7), [
          gw.middleware('helmet', around(r, 0.3)),
          gw.middleware('rateLimit', around(r, 1.1)),
          gw.guard('requireSession', around(r, 2.4)),
          ...(expired
            ? []
            : [
                gw.handler('getMe', around(r, 0.6), [
                  gw.sql('SELECT * FROM users WHERE id = $1', around(r, 3.5)),
                ]),
              ]),
        ]),
      }
    },
  },
  {
    id: 'post-login',
    method: 'POST',
    path: '/auth/login',
    service: 'gateway',
    via: ['gateway'],
    weight: 6,
    build: ({ label, r }) => {
      const wrong = r() < 0.12
      return {
        status: wrong ? 401 : 200,
        root: gw.request(label, around(r, 0.8), [
          gw.middleware('helmet', around(r, 0.3)),
          gw.middleware('rateLimit', around(r, 1.2)),
          gw.middleware('express.json', around(r, 0.6)),
          gw.handler('login', around(r, 1.2), [
            gw.sql('SELECT * FROM users WHERE email = $1', around(r, 4)),
            gw.provider('verifyPassword (argon2)', around(r, 82, 0.18)),
            ...(wrong ? [] : [gw.sql('INSERT INTO sessions (user_id, token) VALUES ($1, $2)', around(r, 5))]),
          ]),
        ]),
      }
    },
  },
  {
    id: 'get-orders',
    method: 'GET',
    path: '/orders',
    service: 'orders-api',
    via: ['gateway', 'orders-api'],
    weight: 10,
    build: ({ label, r, after }) => {
      const orders = ord.sql(
        'SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at DESC',
        around(r, 11),
      )
      // v2.14.0 ดึงรายการสินค้าในลูป ทำให้เกิด N+1 query
      const items = after('orders-api-2-14-0')
        ? Array.from({ length: 14 + Math.floor(r() * 18) }, () =>
            ord.sql('SELECT * FROM order_items WHERE order_id = $1', around(r, 9, 0.3)),
          )
        : [ord.sql('SELECT * FROM order_items WHERE order_id = ANY($1)', around(r, 13))]
      return viaGateway(
        r,
        label,
        'orders-api',
        nest(
          r,
          label,
          ord.handler('OrdersController.list', around(r, 1), [
            ord.provider('OrdersService.listForUser', around(r, 2.2), [
              ord.provider('OrdersRepository.findWithItems', around(r, 2.5), [orders, ...items]),
            ]),
          ]),
        ),
        200,
      )
    },
  },
  {
    id: 'get-order',
    method: 'GET',
    path: '/orders/:id',
    service: 'orders-api',
    via: ['gateway', 'orders-api'],
    weight: 7,
    build: ({ label, r }) => {
      return viaGateway(
        r,
        label,
        'orders-api',
        nest(
          r,
          label,
          ord.handler('OrdersController.get', around(r, 0.8), [
            ord.provider('OrdersService.get', around(r, 1.6), [
              ord.sql('SELECT * FROM orders WHERE id = $1', around(r, 4)),
              ord.sql('SELECT * FROM order_items WHERE order_id = $1', around(r, 6)),
            ]),
          ]),
        ),
        200,
      )
    },
  },
  {
    id: 'get-cart',
    method: 'GET',
    path: '/carts/:id',
    service: 'orders-api',
    via: ['gateway', 'orders-api'],
    weight: 8,
    build: ({ label, r }) => {
      return viaGateway(
        r,
        label,
        'orders-api',
        nest(
          r,
          label,
          ord.handler('CartsController.get', around(r, 0.7), [
            ord.provider('CartsService.get', around(r, 1.8), [
              ord.sql('SELECT * FROM cart_items WHERE cart_id = $1', around(r, 5)),
            ]),
          ]),
        ),
        200,
      )
    },
  },
  {
    id: 'post-orders',
    method: 'POST',
    path: '/orders',
    service: 'orders-api',
    via: ['gateway', 'orders-api', 'catalog-api'],
    weight: 9,
    build: ({ label, r, after }) => {
      if (r() < 0.06) return viaGateway(r, label, 'orders-api', nest(r, label, null, around(r, 2.4)), 400)
      const badCoupon = after('orders-api-2-14-0') && r() < 0.16
      const timeout = !badCoupon && r() < 0.008
      const quote = ord.provider(
        'PricingService.quote',
        around(r, 2),
        badCoupon
          ? [
              ord.provider('PricingService.applyCoupon', around(r, 0.6), [], {
                error: raise(ERRORS.coupon, r),
              }),
            ]
          : [
              ord.external('GET catalog-api/products/prices', around(r, 3), [
                cat.request('GET /products/prices', around(r, 0.5), [
                  cat.guard('verifyServiceToken', around(r, 0.9)),
                  cat.handler('getPrices', around(r, 0.8), [
                    cat.sql('SELECT id, price FROM products WHERE id = ANY($1)', around(r, 6)),
                  ]),
                ]),
              ]),
            ],
      )
      const rest = badCoupon
        ? []
        : [
            ord.provider(
              'PaymentsClient.charge',
              around(r, 1.5),
              [ord.external('POST api.payments.example/charges', timeout ? 3000 : around(r, 118, 0.3))],
              timeout ? { error: raise(ERRORS.payment, r) } : {},
            ),
            ...(timeout
              ? []
              : [
                  ord.sql('INSERT INTO orders (user_id, total, status) VALUES ($1, $2, $3)', around(r, 8)),
                  ord.sql(
                    'INSERT INTO order_items (order_id, product_id, qty) VALUES ($1, $2, $3)',
                    around(r, 7),
                  ),
                ]),
          ]
      return viaGateway(
        r,
        label,
        'orders-api',
        nest(
          r,
          label,
          ord.handler('OrdersController.create', around(r, 1.1), [
            ord.provider('OrdersService.create', around(r, 3), [quote, ...rest]),
          ]),
        ),
        badCoupon ? 500 : timeout ? 504 : 201,
      )
    },
  },
  {
    id: 'post-cancel',
    method: 'POST',
    path: '/orders/:id/cancel',
    service: 'orders-api',
    via: ['gateway', 'orders-api'],
    weight: 2,
    build: ({ label, r }) => {
      const fail = r() < 0.05
      return viaGateway(
        r,
        label,
        'orders-api',
        nest(
          r,
          label,
          ord.handler('OrdersController.cancel', around(r, 0.8), [
            ord.provider('OrdersService.cancel', around(r, 2), [
              ord.sql('SELECT * FROM orders WHERE id = $1 FOR UPDATE', around(r, 6)),
              ord.provider('OrdersRepository.markCancelled', around(r, 1), [
                ord.sql(
                  "UPDATE orders SET status = 'cancelled' WHERE id = $1",
                  fail ? around(r, 1000, 0.05) : around(r, 9),
                  fail ? { error: raise(ERRORS.deadlock, r) } : {},
                ),
              ]),
            ]),
          ]),
        ),
        fail ? 500 : 200,
      )
    },
  },
  {
    id: 'job-receipt',
    method: 'JOB',
    path: 'send-receipt',
    service: 'worker',
    via: ['worker'],
    weight: 5,
    build: ({ label, r }) => {
      const fail = r() < 0.02
      return {
        status: fail ? 500 : 200,
        root: job.request(label, around(r, 1), [
          job.handler('ReceiptProcessor.process', around(r, 2), [
            job.sql('SELECT * FROM orders WHERE id = $1', around(r, 5)),
            job.provider('ReceiptRenderer.toPdf', around(r, 95, 0.25)),
            job.provider('MailerService.send', around(r, 2), [
              job.external(
                'SMTP smtp.example.com',
                around(r, 210, 0.3),
                [],
                fail ? { error: raise(ERRORS.smtp, r) } : {},
              ),
            ]),
          ]),
        ]),
      }
    },
  },
  {
    id: 'job-inventory',
    method: 'JOB',
    path: 'sync-inventory',
    service: 'worker',
    via: ['worker'],
    weight: 3,
    build: ({ label, r, ts }) => {
      const fail = ts >= REDIS_OUTAGE[0] && ts <= REDIS_OUTAGE[1]
      return {
        status: fail ? 500 : 200,
        root: job.request(label, around(r, 1), [
          job.handler('InventoryProcessor.process', around(r, 4), [
            job.provider(
              'InventoryCache.acquireLock',
              around(r, 2),
              [],
              fail ? { error: raise(ERRORS.redis, r) } : {},
            ),
            ...(fail
              ? []
              : [
                  job.external('GET warehouse.example/stock', around(r, 160, 0.3)),
                  job.sql(
                    'UPDATE inventory SET qty = v.qty FROM (VALUES ...) v WHERE sku = v.sku',
                    around(r, 48),
                  ),
                ]),
          ]),
        ]),
      }
    },
  },
]

export const talad: ProjectDef = {
  id: 'talad-shop',
  name: 'Talad Shop',
  description: 'ร้านค้าออนไลน์',
  seed: 20261224,
  requests: 14_000,
  services: {
    gateway: { framework: 'express', version: 'v1.8.1', kind: 'http' },
    'catalog-api': { framework: 'fastify', version: 'v3.2.0', kind: 'http' },
    'orders-api': { framework: 'nestjs', version: 'v2.13.4', kind: 'http' },
    worker: { framework: 'nestjs', version: 'v2.13.4', kind: 'worker' },
  },
  deploys: [
    {
      id: 'catalog-api-3-2-1',
      service: 'catalog-api',
      version: 'v3.2.1',
      previousVersion: 'v3.2.0',
      ts: bangkok('2026-12-23T16:10:00'),
      commit: '7be21f4',
      message: 'perf(search): cache facet counts and retry failed shards',
      author: 'nina',
      filesChanged: ['src/search/search.service.ts', 'src/plugins/cache.ts'],
    },
    {
      id: 'gateway-1-8-2',
      service: 'gateway',
      version: 'v1.8.2',
      previousVersion: 'v1.8.1',
      ts: bangkok('2026-12-23T21:40:00'),
      commit: 'c03d9aa',
      message: 'chore: bump helmet and tidy proxy headers',
      author: 'korn',
      filesChanged: ['package.json', 'src/proxy.ts'],
    },
    {
      id: 'orders-api-2-14-0',
      service: 'orders-api',
      version: 'v2.14.0',
      previousVersion: 'v2.13.4',
      ts: bangkok('2026-12-24T08:52:00'),
      commit: 'e91c5d2',
      message: 'feat(orders): show items in order history, add coupon pricing',
      author: 'korn',
      filesChanged: [
        'src/orders/orders.repository.ts',
        'src/orders/orders.service.ts',
        'src/pricing/pricing.service.ts',
      ],
    },
    {
      id: 'worker-2-14-0',
      service: 'worker',
      version: 'v2.14.0',
      previousVersion: 'v2.13.4',
      ts: bangkok('2026-12-24T08:55:00'),
      commit: 'e91c5d2',
      message: 'feat(orders): show items in order history, add coupon pricing',
      author: 'korn',
      filesChanged: ['src/jobs/receipt.processor.ts'],
    },
  ],
  routes,
  alerts: [
    {
      id: 'rule-orders-p95',
      name: 'รายการคำสั่งซื้อช้า',
      metric: 'p95',
      routeId: 'get-orders',
      threshold: 250,
      windowMinutes: 15,
      channel: 'webhook',
      target: 'https://hooks.example.com/backend-alerts',
      enabled: true,
    },
    {
      id: 'rule-checkout-errors',
      name: 'สั่งซื้อไม่สำเร็จ',
      metric: 'errorRate',
      routeId: 'post-orders',
      threshold: 5,
      windowMinutes: 30,
      channel: 'email',
      target: 'oncall@example.com',
      enabled: true,
    },
    {
      id: 'rule-new-error',
      name: 'พบข้อผิดพลาดใหม่',
      metric: 'newError',
      routeId: 'all',
      threshold: 1,
      windowMinutes: 120,
      channel: 'webhook',
      target: 'https://hooks.example.com/backend-alerts',
      enabled: true,
    },
    {
      id: 'rule-search-p95',
      name: 'ค้นหาสินค้าช้า',
      metric: 'p95',
      routeId: 'get-search',
      threshold: 400,
      windowMinutes: 30,
      channel: 'email',
      target: 'oncall@example.com',
      enabled: false,
    },
  ],
}
