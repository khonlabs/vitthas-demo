import { adapter, raise } from '../adapters'
import { around, intBetween, type Rng } from '../random'
import { app, bangkok, type ErrorDef, lib, type Node, type ProjectDef, type RouteDef } from './types'

const ERRORS = {
  concurrency: {
    type: 'DbUpdateConcurrencyException',
    message: (r) =>
      `The database operation was expected to affect 1 row(s), but actually affected 0 row(s) for route ${intBetween(r, 1000, 9900)}`,
    stack: [
      lib(
        'AffectedCountModificationCommandBatch.ThrowAggregateUpdateConcurrencyException',
        'Microsoft.EntityFrameworkCore.Relational/Update/AffectedCountModificationCommandBatch.cs',
        370,
      ),
      app('DispatchService.AssignDriverAsync', 'src/Dispatch/Services/DispatchService.cs', 104),
      app('ShipmentsController.Assign', 'src/Dispatch/Controllers/ShipmentsController.cs', 67),
    ],
  },
  partner: {
    type: 'PartnerTimeoutError',
    message: (r) => `Partner rate request timed out after ${3000 + intBetween(r, 0, 9)} ms`,
    stack: [
      app('PartnerClient.quote', 'src/lib/partner-client.js', 42),
      app('quoteRates', 'src/methods/quote-rates.js', 19),
      lib('exports.handler', 'node_modules/@hapi/hapi/lib/handler.js', 46),
    ],
  },
} satisfies Record<string, ErrorDef>

const bff = adapter('merchant-bff', 'koa')
const dispatch = adapter('dispatch-api', 'aspnet')
const tracking = adapter('tracking-api', 'echo')
const geo = adapter('geo-api', 'chi')
const rates = adapter('rate-api', 'hapi')

/** ร้านค้าเข้าที่ Koa ก่อน แล้วส่งต่อไปบริการที่รับผิดชอบ */
const viaBff = (r: Rng, name: string, target: string, inner: Node, body = false) =>
  bff.request(name, around(r, 0.3), [
    bff.middleware('koa-helmet', around(r, 0.2)),
    bff.guard('koa-jwt', around(r, 0.8)),
    ...(body ? [bff.pipe('bodyParser', around(r, 0.3))] : []),
    bff.handler(`proxy ${target}`, around(r, 0.4), [
      bff.external(`${name.split(' ', 1)[0]} ${target}`, around(r, 1.5), [inner]),
    ]),
  ])

const aspnet = (r: Rng, name: string, handler: Node, validation?: Node) =>
  dispatch.request(name, around(r, 0.6), [
    dispatch.middleware('ExceptionHandlerMiddleware', around(r, 0.1)),
    dispatch.middleware('RoutingMiddleware', around(r, 0.1)),
    dispatch.guard("[Authorize('Merchant')]", around(r, 0.7)),
    ...(validation ? [validation] : []),
    dispatch.interceptor('AuditActionFilter', around(r, 0.3)),
    handler,
  ])

const locate = (r: Rng) =>
  geo.request('GET /geocode', around(r, 0.1), [
    geo.middleware('middleware.RequestID', around(r, 0.03)),
    geo.middleware('middleware.Recoverer', around(r, 0.03)),
    geo.guard('jwtauth.Verifier', around(r, 0.3)),
    geo.handler('geocode.Handler.Get', around(r, 0.2), [
      geo.provider('geocode.Service.Lookup', around(r, 0.5), [
        geo.sql(
          'SELECT id, location FROM addresses WHERE postcode = $1 ORDER BY similarity(line, $2) DESC LIMIT 1',
          around(r, 8),
        ),
      ]),
    ]),
  ])

const routes: RouteDef[] = [
  {
    id: 'delivery-track',
    method: 'GET',
    path: '/tracking/:code',
    service: 'tracking-api',
    via: ['tracking-api'],
    weight: 30,
    build: ({ r, label, after }) => {
      const missing = r() < 0.03
      // v2.2.0 เพิ่ม index ให้ตารางเหตุการณ์
      const indexed = after('tracking-api-2-2-0')
      return {
        status: missing ? 404 : 200,
        root: tracking.request(label, around(r, 0.1), [
          tracking.middleware('middleware.Recover', around(r, 0.04)),
          tracking.middleware('middleware.RateLimiter', around(r, 0.1)),
          tracking.pipe('c.Bind(&params)', around(r, 0.05)),
          tracking.handler('TrackingHandler.Get', around(r, 0.2), [
            tracking.provider('TrackingService.Timeline', around(r, 0.5), [
              tracking.sql(
                'SELECT status, place, occurred_at FROM shipment_events WHERE code = $1 ORDER BY occurred_at',
                indexed ? around(r, 4) : around(r, 46, 0.4),
              ),
            ]),
          ]),
        ]),
      }
    },
  },
  {
    id: 'delivery-create',
    method: 'POST',
    path: '/shipments',
    service: 'dispatch-api',
    via: ['merchant-bff', 'dispatch-api', 'geo-api'],
    weight: 17,
    build: ({ r, label, after }) => {
      // v7.3.0 ใช้ regex ที่ย้อนกลับไปลองใหม่จำนวนมากเมื่อที่อยู่ยาว
      const validation = dispatch.pipe(
        'CreateShipmentRequestValidator',
        after('dispatch-api-7-3-0') ? around(r, 120, 0.4) : around(r, 1.2),
        [],
        { native: 'FluentValidation' },
      )
      return {
        status: 201,
        root: viaBff(
          r,
          label,
          'dispatch-api/shipments',
          aspnet(
            r,
            label,
            dispatch.handler('ShipmentsController.Create', around(r, 0.6), [
              dispatch.provider('ShipmentService.CreateAsync', around(r, 1.8), [
                dispatch.external('GET geo-api/geocode', around(r, 1.2), [locate(r)]),
                dispatch.sql(
                  'INSERT INTO shipments (code, merchant_id, address_id) VALUES (@p0, @p1, @p2)',
                  around(r, 5),
                ),
              ]),
            ]),
            validation,
          ),
          true,
        ),
      }
    },
  },
  {
    id: 'delivery-assign',
    method: 'POST',
    path: '/shipments/{id}/assign',
    service: 'dispatch-api',
    via: ['dispatch-api'],
    weight: 12,
    build: ({ r, label }) => {
      const conflict = r() < 0.012
      return {
        status: conflict ? 500 : 200,
        root: aspnet(
          r,
          label,
          dispatch.handler('ShipmentsController.Assign', around(r, 0.5), [
            dispatch.provider(
              'DispatchService.AssignDriverAsync',
              around(r, 2.4),
              [
                dispatch.sql('SELECT * FROM drivers WHERE zone_id = @p0 AND available', around(r, 7)),
                ...(conflict
                  ? []
                  : [
                      dispatch.sql(
                        'UPDATE shipments SET driver_id = @p0 WHERE id = @p1 AND version = @p2',
                        around(r, 5),
                      ),
                    ]),
              ],
              conflict ? { error: raise(ERRORS.concurrency, r) } : {},
            ),
          ]),
        ),
      }
    },
  },
  {
    id: 'delivery-rates',
    method: 'POST',
    path: '/rates/quote',
    service: 'rate-api',
    via: ['merchant-bff', 'rate-api'],
    weight: 14,
    build: ({ r, label }) => {
      const timeout = r() < 0.01
      return {
        status: timeout ? 504 : 200,
        root: viaBff(
          r,
          label,
          'rate-api/rates/quote',
          rates.request(label, around(r, 0.4), [
            rates.middleware('onRequest: correlationId', around(r, 0.1)),
            rates.guard('auth strategy: service', around(r, 0.5)),
            rates.pipe('validate.payload (Joi)', around(r, 0.8)),
            rates.handler('quoteHandler', around(r, 0.5), [
              rates.provider('server.methods.quoteRates', around(r, 1.4), [
                rates.sql('SELECT * FROM rate_cards WHERE zone_from = $1 AND zone_to = $2', around(r, 4)),
                rates.external(
                  'POST partner.example/quotes',
                  timeout ? around(r, 3000, 0.002) : around(r, 95, 0.3),
                  [],
                  timeout ? { error: raise(ERRORS.partner, r) } : {},
                ),
              ]),
            ]),
            rates.interceptor('onPreResponse: formatError', around(r, 0.1)),
          ]),
          true,
        ),
      }
    },
  },
  {
    id: 'delivery-geocode',
    method: 'GET',
    path: '/geocode',
    service: 'geo-api',
    via: ['geo-api'],
    weight: 11,
    build: ({ r }) => ({ status: 200, root: locate(r) }),
  },
]

export const songwai: ProjectDef = {
  id: 'song-wai',
  name: 'Song Wai',
  description: 'ขนส่งพัสดุ',
  seed: 551_203,
  requests: 7_000,
  services: {
    'merchant-bff': { framework: 'koa', version: 'v3.5.0', kind: 'http' },
    'dispatch-api': { framework: 'aspnet', version: 'v7.2.4', kind: 'http' },
    'tracking-api': { framework: 'echo', version: 'v2.1.8', kind: 'http' },
    'geo-api': { framework: 'chi', version: 'v1.6.0', kind: 'http' },
    'rate-api': { framework: 'hapi', version: 'v4.0.2', kind: 'http' },
  },
  deploys: [
    {
      id: 'tracking-api-2-2-0',
      service: 'tracking-api',
      version: 'v2.2.0',
      previousVersion: 'v2.1.8',
      ts: bangkok('2026-12-23T20:15:00'),
      commit: '7f0d3ce',
      message: 'perf(tracking): index shipment events by code',
      author: 'bank',
      filesChanged: ['migrations/0042_event_code_index.sql', 'internal/tracking/store.go'],
    },
    {
      id: 'dispatch-api-7-3-0',
      service: 'dispatch-api',
      version: 'v7.3.0',
      previousVersion: 'v7.2.4',
      ts: bangkok('2026-12-24T08:05:00'),
      commit: 'e61b94a',
      message: 'feat(shipments): stricter Thai address validation',
      author: 'mek',
      filesChanged: [
        'src/Dispatch/Validators/CreateShipmentRequestValidator.cs',
        'src/Dispatch/Validators/AddressPattern.cs',
      ],
    },
  ],
  routes,
  alerts: [
    {
      id: 'rule-shipment-p95',
      name: 'สร้างพัสดุช้า',
      metric: 'p95',
      routeId: 'delivery-create',
      threshold: 120,
      windowMinutes: 15,
      channel: 'webhook',
      target: 'https://hooks.example.com/song-wai',
      enabled: true,
    },
    {
      id: 'rule-delivery-new-error',
      name: 'พบข้อผิดพลาดใหม่',
      metric: 'newError',
      routeId: 'all',
      threshold: 1,
      windowMinutes: 120,
      channel: 'email',
      target: 'oncall@example.com',
      enabled: true,
    },
  ],
}
