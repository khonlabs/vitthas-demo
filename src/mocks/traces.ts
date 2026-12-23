import { fingerprintInput, hashParts } from '~/lib/fingerprint'
import { LayerSchema, type Layer, type LayerTimes, type ServiceId, type Span, type SpanError, type TraceSummary } from '~/schemas'
import { DEPLOYS, ERRORS, HOUR, NOW, REDIS_OUTAGE, ROUTES, SERVICES, SPAN_MS, type ErrorKey, type RouteDef } from './fixtures'

type Rng = () => number

export function rngFrom(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const hex = (r: Rng, n: number) => Array.from({ length: n }, () => Math.floor(r() * 16).toString(16)).join('')

/** ค่าแบบ log-normal รอบมัธยฐาน ให้หางยาวเหมือน latency จริง */
function ms(r: Rng, median: number, sigma = 0.35) {
  const z = Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r())
  return median * Math.exp(sigma * z)
}

export function versionAt(service: ServiceId, ts: number) {
  return DEPLOYS.filter((d) => d.service === service && d.ts <= ts).at(-1)?.version ?? SERVICES[service].version
}
const isAfter = (deployId: string, ts: number) => ts >= DEPLOYS.find((d) => d.id === deployId)!.ts

/* ---------- ต้นไม้ของ span ---------- */

type Node = {
  service: ServiceId
  name: string
  layer: Layer
  native: string
  self: number
  children: Node[]
  error?: SpanError
  attrs?: Record<string, string | number>
}

function makeError(key: ErrorKey, r: Rng): SpanError {
  const def = ERRORS[key]
  const message = def.message(r)
  const stack = [...def.stack]
  return { type: def.type, message, stack, fingerprint: hashParts(fingerprintInput(def.type, message, stack)) }
}

/** ตัวช่วยสร้าง span ของแต่ละบริการ ชื่อ native ต่างกันตามเฟรมเวิร์ก แต่ layer ใช้ชุดเดียวกัน */
function builder(service: ServiceId) {
  const mk =
    (layer: Layer, native: string) =>
    (name: string, self: number, children: Node[] = [], extra: Partial<Node> = {}): Node => ({
      service, name, layer, native, self, children, ...extra,
    })
  const fw = SERVICES[service].framework
  return {
    request: mk('request', service === 'worker' ? 'BullMQ job' : 'HTTP request'),
    middleware: mk('middleware', fw === 'fastify' ? 'onRequest hook' : 'middleware'),
    interceptor: mk('middleware', 'interceptor'),
    guard: mk('guard', fw === 'fastify' ? 'preHandler hook' : 'guard'),
    pipe: mk('pipe', fw === 'fastify' ? 'schema validation' : 'pipe'),
    handler: mk('handler', service === 'worker' ? '@Processor' : fw === 'nestjs' ? 'controller method' : 'route handler'),
    provider: mk('provider', fw === 'nestjs' ? '@Injectable provider' : 'service function'),
    db: (statement: string, self: number, extra: Partial<Node> = {}): Node => ({
      service,
      name: statement.replace(/^(\w+)\s.*?\b(FROM|INTO|UPDATE)\s+(\w+).*$/i, '$1 $3').replace(/^UPDATE (\w+) .*$/i, 'UPDATE $1'),
      layer: 'db', native: 'pg client', self, children: [],
      attrs: { 'db.system': 'postgresql', 'db.statement': statement }, ...extra,
    }),
    external: (name: string, self: number, children: Node[] = [], extra: Partial<Node> = {}): Node => ({
      service, name, layer: 'external', native: 'HTTP client', self, children, ...extra,
    }),
  }
}

const gw = builder('gateway')
const cat = builder('catalog-api')
const ord = builder('orders-api')
const job = builder('worker')

type Built = { root: Node; status: number }

function viaGateway(r: Rng, route: RouteDef, inner: Node, status: number): Built {
  return {
    status,
    root: gw.request(`${route.method} ${route.path}`, ms(r, 0.8), [
      gw.middleware('helmet', ms(r, 0.3)),
      gw.middleware('rateLimit', ms(r, 1.1)),
      gw.middleware('requireSession', ms(r, 2.4)),
      gw.handler('proxyHandler', ms(r, 0.7), [gw.external(`HTTP ${route.service}`, ms(r, 2.6), [inner])]),
    ]),
  }
}

const fastify = (r: Rng, route: RouteDef, handler: Node) =>
  cat.request(`${route.method} ${route.path}`, ms(r, 0.5), [
    cat.middleware('requestContext', ms(r, 0.3)),
    cat.guard('verifyServiceToken', ms(r, 0.9)),
    cat.pipe('validateQuerystring', ms(r, 0.4)),
    handler,
  ])

const nest = (r: Rng, route: RouteDef, handler: Node | null, pipeSelf = ms(r, 1.2)) =>
  ord.request(`${route.method} ${route.path}`, ms(r, 0.9), [
    ord.middleware('LoggerMiddleware', ms(r, 0.3)),
    ord.guard('JwtAuthGuard', ms(r, 2.1)),
    ord.guard('RolesGuard', ms(r, 0.5)),
    ord.interceptor('TimingInterceptor', ms(r, 0.4)),
    ord.pipe('ValidationPipe', pipeSelf),
    ...(handler ? [handler] : []),
  ])

function build(route: RouteDef, ts: number, r: Rng): Built {
  switch (route.id) {
    case 'get-products':
      return viaGateway(r, route, fastify(r, route, cat.handler('listProducts', ms(r, 1.5), [
        cat.provider('ProductService.list', ms(r, 3), [
          cat.db('SELECT * FROM products WHERE active = true LIMIT $1 OFFSET $2', ms(r, 14, 0.45)),
          cat.db('SELECT count(*) FROM products WHERE active = true', ms(r, 6)),
        ]),
      ])), 200)
    case 'get-product': {
      const missing = r() < 0.02
      return viaGateway(r, route, fastify(r, route, cat.handler('getProduct', ms(r, 0.8), [
        cat.provider('ProductService.byId', ms(r, 1.2), [
          cat.db('SELECT * FROM products WHERE id = $1', ms(r, 4)),
          ...(missing ? [] : [cat.db('SELECT * FROM product_images WHERE product_id = $1', ms(r, 5))]),
        ]),
      ])), missing ? 404 : 200)
    }
    case 'get-search': {
      const cached = isAfter('catalog-api-3-2-1', ts)
      const fail = !cached && r() < 0.03
      const search = cat.external('POST elasticsearch/products/_search', ms(r, cached ? 58 : 165, 0.4), [], fail ? { error: makeError('shard', r) } : {})
      return viaGateway(r, route, fastify(r, route, cat.handler('searchHandler', ms(r, 1.4), [
        cat.provider('SearchService.query', ms(r, 5), [search]),
      ])), fail ? 500 : 200)
    }
    case 'get-me': {
      const expired = r() < 0.05
      return {
        status: expired ? 401 : 200,
        root: gw.request('GET /me', ms(r, 0.7), [
          gw.middleware('helmet', ms(r, 0.3)),
          gw.middleware('rateLimit', ms(r, 1.1)),
          gw.middleware('requireSession', ms(r, 2.4)),
          ...(expired ? [] : [gw.handler('getMe', ms(r, 0.6), [gw.db('SELECT * FROM users WHERE id = $1', ms(r, 3.5))])]),
        ]),
      }
    }
    case 'post-login': {
      const wrong = r() < 0.12
      return {
        status: wrong ? 401 : 200,
        root: gw.request('POST /auth/login', ms(r, 0.8), [
          gw.middleware('helmet', ms(r, 0.3)),
          gw.middleware('rateLimit', ms(r, 1.2)),
          gw.middleware('express.json', ms(r, 0.6)),
          gw.handler('login', ms(r, 1.2), [
            gw.db('SELECT * FROM users WHERE email = $1', ms(r, 4)),
            gw.provider('verifyPassword (argon2)', ms(r, 82, 0.18)),
            ...(wrong ? [] : [gw.db('INSERT INTO sessions (user_id, token) VALUES ($1, $2)', ms(r, 5))]),
          ]),
        ]),
      }
    }
    case 'get-orders': {
      const orders = ord.db('SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at DESC', ms(r, 11))
      // v2.14.0 ดึงรายการสินค้าในลูป ทำให้เกิด N+1 query
      const items = isAfter('orders-api-2-14-0', ts)
        ? Array.from({ length: 14 + Math.floor(r() * 18) }, () =>
            ord.db('SELECT * FROM order_items WHERE order_id = $1', ms(r, 9, 0.3)))
        : [ord.db('SELECT * FROM order_items WHERE order_id = ANY($1)', ms(r, 13))]
      return viaGateway(r, route, nest(r, route, ord.handler('OrdersController.list', ms(r, 1), [
        ord.provider('OrdersService.listForUser', ms(r, 2.2), [
          ord.provider('OrdersRepository.findWithItems', ms(r, 2.5), [orders, ...items]),
        ]),
      ])), 200)
    }
    case 'get-order':
      return viaGateway(r, route, nest(r, route, ord.handler('OrdersController.get', ms(r, 0.8), [
        ord.provider('OrdersService.get', ms(r, 1.6), [
          ord.db('SELECT * FROM orders WHERE id = $1', ms(r, 4)),
          ord.db('SELECT * FROM order_items WHERE order_id = $1', ms(r, 6)),
        ]),
      ])), 200)
    case 'get-cart':
      return viaGateway(r, route, nest(r, route, ord.handler('CartsController.get', ms(r, 0.7), [
        ord.provider('CartsService.get', ms(r, 1.8), [ord.db('SELECT * FROM cart_items WHERE cart_id = $1', ms(r, 5))]),
      ])), 200)
    case 'post-orders': {
      if (r() < 0.06) return viaGateway(r, route, nest(r, route, null, ms(r, 2.4)), 400)
      const badCoupon = isAfter('orders-api-2-14-0', ts) && r() < 0.16
      const timeout = !badCoupon && r() < 0.008
      const quote = ord.provider('PricingService.quote', ms(r, 2), badCoupon
        ? [ord.provider('PricingService.applyCoupon', ms(r, 0.6), [], { error: makeError('coupon', r) })]
        : [ord.external('GET catalog-api/products/prices', ms(r, 3), [
            cat.request('GET /products/prices', ms(r, 0.5), [
              cat.guard('verifyServiceToken', ms(r, 0.9)),
              cat.handler('getPrices', ms(r, 0.8), [cat.db('SELECT id, price FROM products WHERE id = ANY($1)', ms(r, 6))]),
            ]),
          ])])
      const rest = badCoupon ? [] : [
        ord.provider('PaymentsClient.charge', ms(r, 1.5), [
          ord.external('POST api.payments.example/charges', timeout ? 3000 : ms(r, 118, 0.3)),
        ], timeout ? { error: makeError('payment', r) } : {}),
        ...(timeout ? [] : [
          ord.db('INSERT INTO orders (user_id, total, status) VALUES ($1, $2, $3)', ms(r, 8)),
          ord.db('INSERT INTO order_items (order_id, product_id, qty) VALUES ($1, $2, $3)', ms(r, 7)),
        ]),
      ]
      return viaGateway(r, route, nest(r, route, ord.handler('OrdersController.create', ms(r, 1.1), [
        ord.provider('OrdersService.create', ms(r, 3), [quote, ...rest]),
      ])), badCoupon ? 500 : timeout ? 504 : 201)
    }
    case 'post-cancel': {
      const fail = r() < 0.05
      return viaGateway(r, route, nest(r, route, ord.handler('OrdersController.cancel', ms(r, 0.8), [
        ord.provider('OrdersService.cancel', ms(r, 2), [
          ord.db('SELECT * FROM orders WHERE id = $1 FOR UPDATE', ms(r, 6)),
          ord.provider('OrdersRepository.markCancelled', ms(r, 1), [
            ord.db("UPDATE orders SET status = 'cancelled' WHERE id = $1", fail ? ms(r, 1000, 0.05) : ms(r, 9), fail ? { error: makeError('deadlock', r) } : {}),
          ]),
        ]),
      ])), fail ? 500 : 200)
    }
    case 'job-receipt': {
      const fail = r() < 0.02
      return {
        status: fail ? 500 : 200,
        root: job.request('send-receipt', ms(r, 1), [
          job.handler('ReceiptProcessor.process', ms(r, 2), [
            job.db('SELECT * FROM orders WHERE id = $1', ms(r, 5)),
            job.provider('ReceiptRenderer.toPdf', ms(r, 95, 0.25)),
            job.provider('MailerService.send', ms(r, 2), [
              job.external('SMTP smtp.example.com', ms(r, 210, 0.3), [], fail ? { error: makeError('smtp', r) } : {}),
            ]),
          ]),
        ]),
      }
    }
    default: {
      const fail = ts >= REDIS_OUTAGE[0] && ts <= REDIS_OUTAGE[1]
      return {
        status: fail ? 500 : 200,
        root: job.request('sync-inventory', ms(r, 1), [
          job.handler('InventoryProcessor.process', ms(r, 4), [
            job.provider('InventoryCache.acquireLock', ms(r, 2), [], fail ? { error: makeError('redis', r) } : {}),
            ...(fail ? [] : [
              job.external('GET warehouse.example/stock', ms(r, 160, 0.3)),
              job.db('UPDATE inventory SET qty = v.qty FROM (VALUES ...) v WHERE sku = v.sku', ms(r, 48)),
            ]),
          ]),
        ]),
      }
    }
  }
}

const hasError = (n: Node): boolean => !!n.error || n.children.some(hasError)
const totalOf = (n: Node): number => n.self + n.children.reduce((s, c) => s + totalOf(c), 0)

export const emptyLayers = () => Object.fromEntries(LayerSchema.options.map((l) => [l, 0])) as LayerTimes

function flatten(root: Node, r: Rng, ts: number): Span[] {
  const out: Span[] = []
  const walk = (n: Node, parentId: string | null, start: number) => {
    const id = hex(r, 16)
    out.push({
      id, parentId, service: n.service, framework: SERVICES[n.service].framework,
      name: n.name, layer: n.layer, native: n.native,
      start, duration: totalOf(n), self: n.self, failed: hasError(n), error: n.error ?? null,
      attributes: {
        'service.name': n.service,
        'service.version': versionAt(n.service, ts),
        ...(n.layer === 'db' || n.layer === 'external'
          ? {}
          : { 'fw.name': SERVICES[n.service].framework, 'fw.layer': n.layer, 'fw.native': n.native }),
        ...n.attrs,
      },
    })
    let cursor = start + n.self * (n.children.length ? 0.6 : 1)
    for (const c of n.children) {
      walk(c, id, cursor)
      cursor += totalOf(c)
    }
  }
  walk(root, null, 0)
  return out
}

/* ---------- สร้าง trace ทั้ง 24 ชั่วโมง ---------- */

const TOTAL = 14_000
type Seed = { seed: number; route: RouteDef; ts: number }

let cache: { traces: TraceSummary[]; seeds: Map<string, Seed>; errors: Map<string, { error: SpanError; span: Span }> } | null = null

/** สร้างครั้งเดียวเมื่อถูกเรียกใช้ เรียงจากใหม่ไปเก่า */
export function dataset() {
  if (cache) return cache
  const r = rngFrom(20261224)
  const weightSum = ROUTES.reduce((s, x) => s + x.weight, 0)
  const pickRoute = () => {
    let x = r() * weightSum
    return ROUTES.find((q) => (x -= q.weight) < 0) ?? ROUTES[0]
  }
  const load = (ts: number) => {
    const h = ((ts + 7 * HOUR) % (24 * HOUR)) / HOUR
    return 0.62 - 0.38 * Math.cos(((h - 3) / 24) * 2 * Math.PI)
  }
  const times: number[] = []
  while (times.length < TOTAL) {
    const ts = NOW - r() * SPAN_MS
    if (r() < load(ts)) times.push(Math.floor(ts))
  }
  times.sort((a, b) => b - a)

  const traces: TraceSummary[] = []
  const seeds = new Map<string, Seed>()
  const errors = new Map<string, { error: SpanError; span: Span }>()
  times.forEach((ts, i) => {
    const s: Seed = { seed: Math.imul(i + 1, 2654435761), route: pickRoute(), ts }
    const { id, status, spans } = expand(s)
    const layers = emptyLayers()
    for (const sp of spans) layers[sp.layer] += sp.self
    const bad = spans.find((x) => x.error)
    if (bad?.error) errors.set(id, { error: bad.error, span: bad })
    seeds.set(id, s)
    traces.push({
      id, routeId: s.route.id, method: s.route.method, path: s.route.path, service: s.route.service,
      version: versionAt(s.route.service, ts), ts, duration: spans[0].duration, status, failed: status >= 500,
      layers, fingerprint: bad?.error?.fingerprint ?? null,
    })
  })
  cache = { traces, seeds, errors }
  return cache
}

function expand(s: Seed) {
  const r = rngFrom(s.seed)
  const id = hex(r, 32)
  const { root, status } = build(s.route, s.ts, r)
  return { id, status, spans: flatten(root, r, s.ts) }
}

export function spansOf(traceId: string) {
  const s = dataset().seeds.get(traceId)
  return s ? expand(s).spans : null
}
