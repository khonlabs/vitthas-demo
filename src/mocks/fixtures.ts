import type { AlertInput, Deploy, Framework, ServiceId, StackFrame } from '~/schemas'

/**
 * เวลา "ปัจจุบัน" ของ demo ถูกตรึงไว้ เพื่อให้ข้อมูลเหมือนเดิมทุกครั้งที่เปิด
 * และให้ฝั่ง server กับ browser สร้างข้อมูลชุดเดียวกัน
 */
export const NOW = Date.parse('2026-12-24T10:30:00+07:00')
export const MIN = 60_000
export const HOUR = 60 * MIN
export const SPAN_MS = 24 * HOUR

const at = (iso: string) => Date.parse(`${iso}+07:00`)

export const SERVICES: Record<ServiceId, { framework: Framework; version: string }> = {
  gateway: { framework: 'express', version: 'v1.8.1' },
  'catalog-api': { framework: 'fastify', version: 'v3.2.0' },
  'orders-api': { framework: 'nestjs', version: 'v2.13.4' },
  worker: { framework: 'nestjs', version: 'v2.13.4' },
}

export const DEPLOYS: Deploy[] = [
  {
    id: 'catalog-api-3-2-1',
    service: 'catalog-api',
    version: 'v3.2.1',
    previousVersion: 'v3.2.0',
    ts: at('2026-12-23T16:10:00'),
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
    ts: at('2026-12-23T21:40:00'),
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
    ts: at('2026-12-24T08:52:00'),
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
    ts: at('2026-12-24T08:55:00'),
    commit: 'e91c5d2',
    message: 'feat(orders): show items in order history, add coupon pricing',
    author: 'korn',
    filesChanged: ['src/jobs/receipt.processor.ts'],
  },
]

export type RouteDef = { id: string; method: string; path: string; service: ServiceId; weight: number }

export const ROUTES: RouteDef[] = [
  { id: 'get-products', method: 'GET', path: '/products', service: 'catalog-api', weight: 20 },
  { id: 'get-product', method: 'GET', path: '/products/:id', service: 'catalog-api', weight: 16 },
  { id: 'get-search', method: 'GET', path: '/search', service: 'catalog-api', weight: 12 },
  { id: 'get-me', method: 'GET', path: '/me', service: 'gateway', weight: 10 },
  { id: 'post-login', method: 'POST', path: '/auth/login', service: 'gateway', weight: 6 },
  { id: 'get-orders', method: 'GET', path: '/orders', service: 'orders-api', weight: 10 },
  { id: 'get-order', method: 'GET', path: '/orders/:id', service: 'orders-api', weight: 7 },
  { id: 'post-orders', method: 'POST', path: '/orders', service: 'orders-api', weight: 9 },
  { id: 'post-cancel', method: 'POST', path: '/orders/:id/cancel', service: 'orders-api', weight: 2 },
  { id: 'get-cart', method: 'GET', path: '/carts/:id', service: 'orders-api', weight: 8 },
  { id: 'job-receipt', method: 'JOB', path: 'send-receipt', service: 'worker', weight: 5 },
  { id: 'job-inventory', method: 'JOB', path: 'sync-inventory', service: 'worker', weight: 3 },
]

const app = (fn: string, file: string, line: number): StackFrame => ({ fn, file, line, inApp: true })
const lib = (fn: string, file: string, line: number): StackFrame => ({ fn, file, line, inApp: false })

export const ERRORS = {
  coupon: {
    type: 'TypeError',
    message: () => "Cannot read properties of undefined (reading 'discountRate')",
    stack: [
      app('PricingService.applyCoupon', 'src/pricing/pricing.service.ts', 48),
      app('PricingService.quote', 'src/pricing/pricing.service.ts', 27),
      app('OrdersService.create', 'src/orders/orders.service.ts', 63),
      app('OrdersController.create', 'src/orders/orders.controller.ts', 31),
      lib('RouterExecutionContext.handler', 'node_modules/@nestjs/core/router/router-execution-context.js', 46),
    ],
  },
  payment: {
    type: 'PaymentTimeoutError',
    message: (r: () => number) =>
      `Payment provider did not respond within 3000ms (charge ch_${Math.floor(r() * 1e9).toString(36)})`,
    stack: [
      app('PaymentsClient.charge', 'src/payments/payments.client.ts', 72),
      app('OrdersService.create', 'src/orders/orders.service.ts', 71),
      app('OrdersController.create', 'src/orders/orders.controller.ts', 31),
      lib('RouterExecutionContext.handler', 'node_modules/@nestjs/core/router/router-execution-context.js', 46),
    ],
  },
  deadlock: {
    type: 'QueryFailedError',
    message: (r: () => number) => `deadlock detected while updating order ${10000 + Math.floor(r() * 9000)}`,
    stack: [
      lib('PostgresQueryRunner.query', 'node_modules/typeorm/driver/postgres/PostgresQueryRunner.js', 219),
      app('OrdersRepository.markCancelled', 'src/orders/orders.repository.ts', 94),
      app('OrdersService.cancel', 'src/orders/orders.service.ts', 118),
      app('OrdersController.cancel', 'src/orders/orders.controller.ts', 52),
    ],
  },
  shard: {
    type: 'ResponseError',
    message: (r: () => number) => `search_phase_execution_exception: shard ${Math.floor(r() * 5)} failed`,
    stack: [
      lib('SniffingTransport.request', 'node_modules/@elastic/transport/lib/Transport.js', 479),
      app('SearchService.query', 'src/search/search.service.ts', 38),
      app('searchHandler', 'src/routes/search.ts', 17),
    ],
  },
  redis: {
    type: 'Error',
    message: (r: () => number) => `connect ECONNREFUSED 10.0.3.${10 + Math.floor(r() * 6)}:6379`,
    stack: [
      lib('TCPConnectWrap.afterConnect', 'node:net', 1637),
      app('InventoryCache.acquireLock', 'src/inventory/inventory.cache.ts', 22),
      app('InventoryProcessor.process', 'src/jobs/inventory.processor.ts', 35),
    ],
  },
  smtp: {
    type: 'SmtpError',
    message: (r: () => number) => `550 mailbox unavailable: user${Math.floor(r() * 9000)}@example.com`,
    stack: [
      lib('SMTPConnection._formatError', 'node_modules/nodemailer/lib/smtp-connection/index.js', 798),
      app('MailerService.send', 'src/mailer/mailer.service.ts', 41),
      app('ReceiptProcessor.process', 'src/jobs/receipt.processor.ts', 29),
    ],
  },
} as const
export type ErrorKey = keyof typeof ERRORS

export const REDIS_OUTAGE: [number, number] = [at('2026-12-23T13:20:00'), at('2026-12-23T14:05:00')]

export const SEED_ALERTS: (AlertInput & { id: string; enabled: boolean })[] = [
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
]
