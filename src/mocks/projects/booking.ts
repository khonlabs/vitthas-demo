import { adapter, raise } from '../adapters'
import { around, intBetween, type Rng } from '../random'
import { app, bangkok, type ErrorDef, lib, type Node, type ProjectDef, type RouteDef } from './types'

const ERRORS = {
  nilPointer: {
    type: 'runtime.Error',
    message: () => 'runtime error: invalid memory address or nil pointer dereference',
    stack: [
      app('search.(*Filter).Apply', 'internal/search/filter.go', 73),
      app('search.(*Service).Find', 'internal/search/service.go', 41),
      app('handler.(*Search).Get', 'internal/handler/search.go', 36),
      lib('fiber.(*App).next', 'github.com/gofiber/fiber/v3/router.go', 172),
    ],
  },
  lockWait: {
    type: 'QueryException',
    message: (r) =>
      `SQLSTATE[HY000]: General error: 1205 Lock wait timeout exceeded (room_id ${intBetween(r, 100, 990)})`,
    stack: [
      lib(
        'Illuminate\\Database\\Connection->runQueryCallback',
        'vendor/laravel/framework/src/Illuminate/Database/Connection.php',
        829,
      ),
      app('App\\Services\\BookingService->reserve', 'app/Services/BookingService.php', 96),
      app(
        'App\\Http\\Controllers\\BookingController->store',
        'app/Http/Controllers/BookingController.php',
        44,
      ),
      lib(
        'Illuminate\\Routing\\Controller->callAction',
        'vendor/laravel/framework/src/Illuminate/Routing/Controller.php',
        54,
      ),
    ],
  },
  channel: {
    type: 'ConnectionException',
    message: (r) =>
      `cURL error 28: Operation timed out after ${10_000 + intBetween(r, 0, 9)} milliseconds for channel ${intBetween(r, 1, 7)}`,
    stack: [
      lib(
        'Illuminate\\Http\\Client\\PendingRequest->send',
        'vendor/laravel/framework/src/Illuminate/Http/Client/PendingRequest.php',
        912,
      ),
      app('App\\Services\\ChannelClient->pushRates', 'app/Services/ChannelClient.php', 58),
      app('App\\Jobs\\SyncChannelRates->handle', 'app/Jobs/SyncChannelRates.php', 37),
    ],
  },
} satisfies Record<string, ErrorDef>

const api = adapter('booking-api', 'laravel')
const search = adapter('search-api', 'fiber')
const hook = adapter('payment-hooks', 'elysia')
const queue = adapter('queue', 'laravel', { request: 'queued job', handler: 'job handle()' })

/** ช่วงที่ระบบของช่องทางขายปลายทางล่ม */
const CHANNEL_OUTAGE = [bangkok('2026-12-24T03:10:00'), bangkok('2026-12-24T04:00:00')] as const

type LaravelStages = { form?: string; policy?: string; audit?: boolean }

const laravel = (r: Rng, name: string, action: Node | null, { form, policy, audit }: LaravelStages = {}) =>
  api.request(name, around(r, 3.2), [
    api.middleware('TrustProxies', around(r, 0.2)),
    api.middleware('HandleCors', around(r, 0.2)),
    api.guard('auth:sanctum', around(r, 1.6), [
      api.sql('SELECT * FROM personal_access_tokens WHERE token = ? LIMIT 1', around(r, 2)),
    ]),
    // v5.3.0 ส่งบันทึกการใช้งานออกไปแบบรอผลใน middleware
    ...(audit ? [api.middleware('RecordAuditTrail', around(r, 118, 0.22))] : []),
    api.middleware('SubstituteBindings', around(r, 0.9)),
    ...(form ? [api.pipe(form, around(r, 1.8))] : []),
    ...(policy ? [api.guard(policy, around(r, 0.7), [], { native: 'Policy' })] : []),
    ...(action ? [action] : []),
  ])

const fiber = (r: Rng, name: string, handler: Node) =>
  search.request(name, around(r, 0.12), [
    search.middleware('recover.New', around(r, 0.04)),
    search.middleware('requestid.New', around(r, 0.04)),
    search.guard('keyauth.New', around(r, 0.15)),
    search.pipe('c.Bind().Query(&q)', around(r, 0.12)),
    handler,
  ])

const availability = (r: Rng) =>
  search.provider('availability.Service.Check', around(r, 0.6), [
    search.redis('MGET availability:room', around(r, 1.1)),
    search.sql(
      'SELECT room_id, date, remaining FROM inventories WHERE hotel_id = ? AND date BETWEEN ? AND ?',
      around(r, 7),
    ),
  ])

const routes: RouteDef[] = [
  {
    id: 'booking-search',
    method: 'GET',
    path: '/search',
    service: 'search-api',
    via: ['search-api'],
    weight: 21,
    build: ({ r, label, after }) => {
      // v1.10.0 เพิ่มตัวกรองใหม่ แต่ไม่ได้เช็คกรณีที่ผู้ใช้ไม่ส่งตัวกรองมา
      const crash = after('search-api-1-10-0') && r() < 0.085
      return {
        status: crash ? 500 : 200,
        root: fiber(
          r,
          label,
          search.handler('Search.Get', around(r, 0.3), [
            search.provider('search.Service.Find', around(r, 2.2), [
              search.provider(
                'search.Filter.Apply',
                around(r, 0.2),
                [],
                crash ? { error: raise(ERRORS.nilPointer, r) } : {},
              ),
              ...(crash
                ? []
                : [
                    search.external('POST meilisearch/indexes/hotels/search', around(r, 16, 0.4)),
                    search.sql(
                      'SELECT hotel_id, MIN(price) FROM rates WHERE hotel_id IN (?) GROUP BY hotel_id',
                      around(r, 9),
                    ),
                  ]),
            ]),
          ]),
        ),
      }
    },
  },
  {
    id: 'booking-availability',
    method: 'GET',
    path: '/availability',
    service: 'search-api',
    via: ['search-api'],
    weight: 15,
    build: ({ r, label }) => ({
      status: 200,
      root: fiber(r, label, search.handler('Availability.Get', around(r, 0.3), [availability(r)])),
    }),
  },
  {
    id: 'booking-hotel',
    method: 'GET',
    path: '/hotels/{hotel}',
    service: 'booking-api',
    via: ['booking-api'],
    weight: 14,
    build: ({ r, label }) => {
      const missing = r() < 0.025
      return {
        status: missing ? 404 : 200,
        root: laravel(
          r,
          label,
          missing
            ? null
            : api.handler('HotelController@show', around(r, 1.8), [
                api.provider('HotelService->withRooms', around(r, 2.6), [
                  api.sql('SELECT * FROM hotels WHERE id = ? LIMIT 1', around(r, 3)),
                  api.sql('SELECT * FROM rooms WHERE hotel_id IN (?)', around(r, 6)),
                  api.sql('SELECT * FROM photos WHERE hotel_id IN (?)', around(r, 5)),
                ]),
                api.provider('HotelResource->toArray', around(r, 4), [], { native: 'JsonResource' }),
              ]),
        ),
      }
    },
  },
  {
    id: 'booking-list',
    method: 'GET',
    path: '/bookings',
    service: 'booking-api',
    via: ['booking-api'],
    weight: 11,
    build: ({ r, label, after }) => ({
      status: 200,
      root: laravel(
        r,
        label,
        api.handler('BookingController@index', around(r, 1.6), [
          api.provider('BookingService->upcoming', around(r, 2.4), [
            api.sql(
              'SELECT * FROM bookings WHERE user_id = ? AND check_in >= ? ORDER BY check_in',
              around(r, 7),
            ),
            api.sql('SELECT * FROM hotels WHERE id IN (?)', around(r, 4)),
          ]),
          api.provider('BookingResource->toArray', around(r, 3), [], { native: 'JsonResource' }),
        ]),
        { policy: 'BookingPolicy@viewAny', audit: after('booking-api-5-3-0') },
      ),
    }),
  },
  {
    id: 'booking-create',
    method: 'POST',
    path: '/bookings',
    service: 'booking-api',
    via: ['booking-api', 'search-api'],
    weight: 9,
    build: ({ r, label, after }) => {
      const audit = after('booking-api-5-3-0')
      if (r() < 0.07)
        return { status: 422, root: laravel(r, label, null, { form: 'StoreBookingRequest', audit }) }
      const locked = r() < 0.012
      return {
        status: locked ? 500 : 201,
        root: laravel(
          r,
          label,
          api.handler('BookingController@store', around(r, 2), [
            api.provider('BookingService->reserve', around(r, 4.5), [
              api.external('GET search-api/availability', around(r, 2), [
                fiber(
                  r,
                  'GET /availability',
                  search.handler('Availability.Get', around(r, 0.3), [availability(r)]),
                ),
              ]),
              api.sql(
                'SELECT * FROM inventories WHERE room_id = ? AND date BETWEEN ? AND ? FOR UPDATE',
                locked ? around(r, 2000, 0.03) : around(r, 9),
                locked ? { error: raise(ERRORS.lockWait, r) } : {},
              ),
              ...(locked
                ? []
                : [
                    api.sql(
                      'INSERT INTO bookings (user_id, room_id, check_in, check_out, total) VALUES (?, ?, ?, ?, ?)',
                      around(r, 7),
                    ),
                    api.external('POST pay.example/payment-intents', around(r, 230, 0.28)),
                    api.provider(
                      'SendBookingConfirmation::dispatch',
                      around(r, 0.6),
                      [api.redis('RPUSH queues:mail', around(r, 0.9))],
                      { native: 'queued job' },
                    ),
                  ]),
            ]),
          ]),
          { form: 'StoreBookingRequest', policy: 'BookingPolicy@create', audit },
        ),
      }
    },
  },
  {
    id: 'booking-update',
    method: 'PATCH',
    path: '/bookings/{booking}',
    service: 'booking-api',
    via: ['booking-api'],
    weight: 5,
    build: ({ r, label, after }) => {
      const denied = r() < 0.05
      return {
        status: denied ? 403 : 200,
        root: laravel(
          r,
          label,
          denied
            ? null
            : api.handler('BookingController@update', around(r, 1.6), [
                api.provider('BookingService->reschedule', around(r, 3), [
                  api.sql('UPDATE bookings SET check_in = ?, check_out = ? WHERE id = ?', around(r, 8)),
                  api.sql('INSERT INTO booking_events (booking_id, type) VALUES (?, ?)', around(r, 5)),
                ]),
              ]),
          { form: 'UpdateBookingRequest', policy: 'BookingPolicy@update', audit: after('booking-api-5-3-0') },
        ),
      }
    },
  },
  {
    id: 'booking-webhook',
    method: 'POST',
    path: '/webhooks/payment',
    service: 'payment-hooks',
    via: ['payment-hooks'],
    weight: 7,
    build: ({ r, label }) => {
      const forged = r() < 0.01
      return {
        status: forged ? 401 : 200,
        root: hook.request(label, around(r, 0.3), [
          hook.middleware('onRequest: tracing', around(r, 0.1)),
          hook.guard('beforeHandle: verifySignature', around(r, 0.8)),
          ...(forged
            ? []
            : [
                hook.pipe('body: t.Object', around(r, 0.2)),
                hook.handler('POST /webhooks/payment', around(r, 0.4), [
                  hook.provider('PaymentEvents.apply', around(r, 0.9), [
                    hook.sql(
                      'INSERT INTO payment_events (id, payload) VALUES ($1, $2) ON CONFLICT DO NOTHING',
                      around(r, 4),
                    ),
                    hook.sql("UPDATE bookings SET status = 'paid' WHERE id = $1", around(r, 5)),
                  ]),
                ]),
              ]),
        ]),
      }
    },
  },
  {
    id: 'job-confirmation',
    method: 'JOB',
    path: 'SendBookingConfirmation',
    service: 'queue',
    via: ['queue'],
    weight: 6,
    build: ({ r, label }) => ({
      status: 200,
      root: queue.request(label, around(r, 2), [
        queue.handler('SendBookingConfirmation->handle', around(r, 2), [
          queue.sql('SELECT * FROM bookings WHERE id = ? LIMIT 1', around(r, 4)),
          queue.provider('BookingConfirmed->render', around(r, 34), [], { native: 'Mailable' }),
          queue.external('POST mail.example/send', around(r, 150, 0.3)),
        ]),
      ]),
    }),
  },
  {
    id: 'job-rates',
    method: 'JOB',
    path: 'SyncChannelRates',
    service: 'queue',
    via: ['queue'],
    weight: 3,
    build: ({ r, label, ts }) => {
      const fail = ts >= CHANNEL_OUTAGE[0] && ts <= CHANNEL_OUTAGE[1]
      return {
        status: fail ? 500 : 200,
        root: queue.request(label, around(r, 2), [
          queue.handler('SyncChannelRates->handle', around(r, 3), [
            queue.sql('SELECT * FROM rooms WHERE sync_enabled = 1', around(r, 6)),
            ...Array.from({ length: intBetween(r, 8, 16) }, () =>
              queue.sql('SELECT * FROM rates WHERE room_id = ?', around(r, 4, 0.3)),
            ),
            queue.provider(
              'ChannelClient->pushRates',
              around(r, 2),
              [
                queue.external(
                  'PUT channels.example/rates',
                  fail ? around(r, 4000, 0.02) : around(r, 260, 0.3),
                ),
              ],
              fail ? { error: raise(ERRORS.channel, r) } : {},
            ),
          ]),
        ]),
      }
    },
  },
]

export const phak: ProjectDef = {
  id: 'phak-booking',
  name: 'Phak Booking',
  description: 'จองที่พัก',
  seed: 77_301,
  requests: 11_000,
  services: {
    'booking-api': { framework: 'laravel', version: 'v5.2.1', kind: 'http' },
    'search-api': { framework: 'fiber', version: 'v1.9.2', kind: 'http' },
    'payment-hooks': { framework: 'elysia', version: 'v0.6.0', kind: 'http' },
    queue: { framework: 'laravel', version: 'v5.2.1', kind: 'worker' },
  },
  deploys: [
    {
      id: 'search-api-1-10-0',
      service: 'search-api',
      version: 'v1.10.0',
      previousVersion: 'v1.9.2',
      ts: bangkok('2026-12-24T07:15:00'),
      commit: '5bc27d9',
      message: 'feat(search): filter by amenities',
      author: 'pluem',
      filesChanged: ['internal/search/filter.go', 'internal/handler/search.go'],
    },
    {
      id: 'booking-api-5-3-0',
      service: 'booking-api',
      version: 'v5.3.0',
      previousVersion: 'v5.2.1',
      ts: bangkok('2026-12-24T09:05:00'),
      commit: 'd2e6a40',
      message: 'feat(audit): record every booking request to audit service',
      author: 'fern',
      filesChanged: ['app/Http/Middleware/RecordAuditTrail.php', 'bootstrap/app.php', 'config/audit.php'],
    },
  ],
  routes,
  alerts: [
    {
      id: 'rule-search-errors',
      name: 'ค้นหาที่พักล้มเหลว',
      metric: 'errorRate',
      routeId: 'booking-search',
      threshold: 3,
      windowMinutes: 15,
      channel: 'webhook',
      target: 'https://hooks.example.com/phak-alerts',
      enabled: true,
    },
    {
      id: 'rule-bookings-p95',
      name: 'หน้ารายการจองช้า',
      metric: 'p95',
      routeId: 'booking-list',
      threshold: 120,
      windowMinutes: 30,
      channel: 'email',
      target: 'oncall@example.com',
      enabled: true,
    },
    {
      id: 'rule-booking-create',
      name: 'จองไม่สำเร็จ',
      metric: 'errorRate',
      routeId: 'booking-create',
      threshold: 8,
      windowMinutes: 60,
      channel: 'webhook',
      target: 'https://hooks.example.com/phak-alerts',
      enabled: true,
    },
  ],
}
