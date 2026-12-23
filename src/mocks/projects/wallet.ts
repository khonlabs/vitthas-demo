import { adapter, raise } from '../adapters'
import { around, type Rng } from '../random'
import { app, bangkok, type ErrorDef, lib, type Node, type ProjectDef, type RouteDef } from './types'

const ERRORS = {
  pool: {
    type: 'SQLTransientConnectionException',
    message: (r) =>
      `HikariPool-1 - Connection is not available, request timed out after ${1500 + Math.floor(r() * 9)}ms`,
    stack: [
      lib('HikariPool.createTimeoutException', 'com/zaxxer/hikari/pool/HikariPool.java', 696),
      app('RiskProfileRepository.findByAccountId', 'com/kapao/risk/profile/RiskProfileRepository.java', 24),
      app('RiskService.score', 'com/kapao/risk/RiskService.java', 88),
      app('RiskController.score', 'com/kapao/risk/RiskController.java', 41),
      lib(
        'InvocableHandlerMethod.doInvoke',
        'org/springframework/web/method/support/InvocableHandlerMethod.java',
        255,
      ),
    ],
  },
  serialization: {
    type: 'pgconn.PgError',
    message: () => 'ERROR: could not serialize access due to concurrent update (SQLSTATE 40001)',
    stack: [
      lib('pgx.(*Conn).Exec', 'github.com/jackc/pgx/v5/conn.go', 467),
      app('ledger.(*Store).PostEntries', 'internal/ledger/store.go', 118),
      app('ledger.(*Service).Transfer', 'internal/ledger/service.go', 64),
      app('httpapi.(*Server).PostTransfer', 'internal/httpapi/transfer.go', 52),
      lib('gin.(*Context).Next', 'github.com/gin-gonic/gin/context.go', 185),
    ],
  },
  bank: {
    type: 'BankGatewayError',
    message: (r) => `Bank gateway returned 503 for reference ref_${Math.floor(r() * 1e9).toString(36)}`,
    stack: [
      app('BankClient.requestTopup', 'src/modules/topup/bank.client.ts', 57),
      app('TopupService.create', 'src/modules/topup/topup.service.ts', 33),
      app('topupRoutes.post', 'src/modules/topup/index.ts', 21),
      lib('Elysia.handle', 'node_modules/elysia/dist/index.mjs', 1043),
    ],
  },
  kafka: {
    type: 'CommitFailedException',
    message: (r) =>
      `Offset commit failed on partition payout-events-${Math.floor(r() * 6)}: the consumer is not part of an active group`,
    stack: [
      lib(
        'ConsumerCoordinator.sendOffsetCommitRequest',
        'org/apache/kafka/clients/consumer/internals/ConsumerCoordinator.java',
        1256,
      ),
      app('PayoutListener.onMessage', 'com/kapao/settlement/PayoutListener.java', 47),
    ],
  },
} satisfies Record<string, ErrorDef>

const edge = adapter('edge-bff', 'hono')
const wallet = adapter('wallet-api', 'elysia')
const ledger = adapter('ledger', 'gin')
const risk = adapter('risk-engine', 'spring')
const settle = adapter('settlement', 'spring', { request: 'Kafka record', handler: '@KafkaListener' })

/** ทุกคำขอเข้าที่ Hono ก่อน แล้วส่งต่อไป Elysia */
const viaEdge = (r: Rng, name: string, inner: Node | null, status: number, body = false) => ({
  status,
  root: edge.request(name, around(r, 0.4), [
    edge.middleware('requestId', around(r, 0.1)),
    edge.middleware('secureHeaders', around(r, 0.2)),
    edge.guard('jwt', around(r, 0.9)),
    ...(body ? [edge.pipe("zValidator('json')", around(r, 0.5))] : []),
    ...(inner
      ? [
          edge.handler('proxyToWallet', around(r, 0.4), [
            edge.external('fetch wallet-api', around(r, 1.8), [inner]),
          ]),
        ]
      : []),
  ]),
})

const elysia = (r: Rng, name: string, handler: Node, body = false) =>
  wallet.request(name, around(r, 0.3), [
    wallet.middleware('onRequest: tracing', around(r, 0.1)),
    wallet.interceptor('derive: account', around(r, 0.6), [
      wallet.redis('GET session:account', around(r, 0.7)),
    ]),
    wallet.guard('beforeHandle: requireActive', around(r, 0.3)),
    wallet.pipe(body ? 'body: t.Object' : 'query: t.Object', around(r, 0.2)),
    handler,
  ])

const gin = (r: Rng, name: string, handler: Node, body = false) =>
  ledger.request(name, around(r, 0.15), [
    ledger.middleware('gin.Recovery', around(r, 0.05)),
    ledger.middleware('middleware.Logger', around(r, 0.1)),
    ledger.guard('middleware.VerifyServiceToken', around(r, 0.5)),
    ...(body ? [ledger.pipe('ShouldBindJSON(&req)', around(r, 0.1))] : []),
    handler,
  ])

const spring = (r: Rng, name: string, handler: Node) =>
  risk.request(name, around(r, 0.9), [
    risk.middleware('CharacterEncodingFilter', around(r, 0.1)),
    risk.middleware('MdcLoggingFilter', around(r, 0.2)),
    risk.guard('AuthorizationFilter', around(r, 1.4)),
    risk.interceptor('MetricsInterceptor', around(r, 0.2)),
    risk.pipe('@Valid ScoreRequest', around(r, 0.8)),
    handler,
  ])

const ledgerEntries = (r: Rng) => [
  ledger.sql('SELECT balance FROM accounts WHERE id = $1 FOR UPDATE', around(r, 3)),
  ledger.sql('INSERT INTO entries (account_id, amount, ref) VALUES ($1, $2, $3), ($4, $5, $6)', around(r, 4)),
  ledger.sql('UPDATE accounts SET balance = balance + $2 WHERE id = $1', around(r, 3)),
]

const routes: RouteDef[] = [
  {
    id: 'wallet-balance',
    method: 'GET',
    path: '/v1/balance',
    service: 'wallet-api',
    via: ['edge-bff', 'wallet-api', 'ledger'],
    weight: 22,
    build: ({ r, label }) =>
      viaEdge(
        r,
        label,
        elysia(
          r,
          label,
          wallet.handler('GET /balance', around(r, 0.3), [
            wallet.provider('BalanceService.current', around(r, 0.8), [
              wallet.external('GET ledger/accounts/:id', around(r, 1.4), [
                gin(
                  r,
                  'GET /accounts/:id',
                  ledger.handler('Server.GetAccount', around(r, 0.2), [
                    ledger.provider('Service.Balance', around(r, 0.3), [
                      ledger.sql('SELECT balance, updated_at FROM accounts WHERE id = $1', around(r, 2)),
                    ]),
                  ]),
                ),
              ]),
            ]),
          ]),
        ),
        200,
      ),
  },
  {
    id: 'wallet-transactions',
    method: 'GET',
    path: '/v1/transactions',
    service: 'wallet-api',
    via: ['edge-bff', 'wallet-api', 'ledger'],
    weight: 16,
    build: ({ r, label, after }) => {
      // v1.12.0 เปลี่ยนจาก offset เป็น keyset pagination
      const keyset = after('wallet-api-1-12-0')
      const query = keyset
        ? ledger.sql(
            'SELECT * FROM entries WHERE account_id = $1 AND id < $2 ORDER BY id DESC LIMIT 50',
            around(r, 6),
          )
        : ledger.sql(
            'SELECT * FROM entries WHERE account_id = $1 ORDER BY id DESC LIMIT 50 OFFSET $2',
            around(r, 88, 0.45),
          )
      return viaEdge(
        r,
        label,
        elysia(
          r,
          label,
          wallet.handler('GET /transactions', around(r, 0.5), [
            wallet.provider('TransactionService.list', around(r, 1.6), [
              wallet.external('GET ledger/entries', around(r, 1.6), [
                gin(
                  r,
                  'GET /entries',
                  ledger.handler('Server.ListEntries', around(r, 0.4), [
                    ledger.provider('Service.List', around(r, 0.6), [query]),
                  ]),
                ),
              ]),
              wallet.sql('SELECT * FROM merchants WHERE id = ANY($1)', around(r, 4)),
            ]),
          ]),
        ),
        200,
      )
    },
  },
  {
    id: 'wallet-transfer',
    method: 'POST',
    path: '/v1/transfers',
    service: 'wallet-api',
    via: ['edge-bff', 'wallet-api', 'risk-engine', 'ledger'],
    weight: 13,
    build: ({ r, label, after }) => {
      if (r() < 0.04) return viaEdge(r, label, null, 422, true)
      // v4.6.0 ตรวจรายชื่อต้องห้ามกับบริการภายนอกทุกครั้งแทนการอ่านจาก cache
      const screens = after('risk-engine-4-6-0')
      const noConnection = screens && r() < 0.02
      const conflict = !noConnection && r() < 0.006
      const profile = noConnection
        ? risk.provider('RiskProfileRepository.findByAccountId', around(r, 1502, 0.002), [], {
            native: '@Repository bean',
            error: raise(ERRORS.pool, r),
          })
        : risk.provider(
            'RiskProfileRepository.findByAccountId',
            around(r, 0.6),
            [risk.sql('SELECT * FROM risk_profiles WHERE account_id = $1', around(r, 4))],
            { native: '@Repository bean' },
          )
      const screening = screens
        ? risk.external('GET sanctions.example/v2/screen', around(r, 205, 0.28))
        : risk.redis('SISMEMBER sanctions:list', around(r, 0.8))
      const scored = spring(
        r,
        'POST /score',
        risk.handler('RiskController.score', around(r, 0.5), [
          risk.provider('RiskService.score', around(r, 5), [
            profile,
            ...(noConnection
              ? []
              : [
                  risk.provider('SanctionsClient.screen', around(r, 0.8), [screening], {
                    native: '@Component bean',
                  }),
                  risk.provider('RuleEngine.evaluate', around(r, 14, 0.25), [], {
                    native: '@Component bean',
                  }),
                ]),
          ]),
        ]),
      )
      const posted = gin(
        r,
        'POST /transfers',
        ledger.handler('Server.PostTransfer', around(r, 0.4), [
          ledger.provider('Service.Transfer', around(r, 0.8), [
            ledger.provider(
              'Store.PostEntries',
              around(r, 0.5),
              conflict ? [] : ledgerEntries(r),
              conflict ? { error: raise(ERRORS.serialization, r) } : {},
            ),
          ]),
        ]),
        true,
      )
      const failed = noConnection || conflict
      return viaEdge(
        r,
        label,
        elysia(
          r,
          label,
          wallet.handler('POST /transfers', around(r, 0.6), [
            wallet.provider('TransferService.create', around(r, 2), [
              wallet.external('POST risk-engine/score', around(r, 1.8), [scored]),
              ...(noConnection ? [] : [wallet.external('POST ledger/transfers', around(r, 1.6), [posted])]),
              ...(failed
                ? []
                : [
                    wallet.sql(
                      'INSERT INTO transfers (id, from_id, to_id, amount) VALUES ($1, $2, $3, $4)',
                      around(r, 5),
                    ),
                  ]),
            ]),
          ]),
          true,
        ),
        failed ? 500 : 201,
        true,
      )
    },
  },
  {
    id: 'wallet-topup',
    method: 'POST',
    path: '/v1/topups',
    service: 'wallet-api',
    via: ['edge-bff', 'wallet-api', 'ledger'],
    weight: 7,
    build: ({ r, label }) => {
      const fail = r() < 0.015
      return viaEdge(
        r,
        label,
        elysia(
          r,
          label,
          wallet.handler('POST /topups', around(r, 0.5), [
            wallet.provider('TopupService.create', around(r, 1.8), [
              wallet.provider(
                'BankClient.requestTopup',
                around(r, 1),
                [wallet.external('POST bank.example/qr/charges', around(r, 240, 0.3))],
                fail ? { error: raise(ERRORS.bank, r) } : {},
              ),
              ...(fail
                ? []
                : [
                    wallet.external('POST ledger/entries', around(r, 1.5), [
                      gin(
                        r,
                        'POST /entries',
                        ledger.handler('Server.PostEntry', around(r, 0.3), [
                          ledger.provider('Store.PostEntries', around(r, 0.5), ledgerEntries(r)),
                        ]),
                        true,
                      ),
                    ]),
                  ]),
            ]),
          ]),
          true,
        ),
        fail ? 502 : 201,
        true,
      )
    },
  },
  {
    id: 'wallet-rates',
    method: 'GET',
    path: '/v1/rates',
    service: 'edge-bff',
    via: ['edge-bff'],
    weight: 14,
    build: ({ r, label }) => {
      const miss = r() < 0.08
      return {
        status: 200,
        root: edge.request(label, around(r, 0.4), [
          edge.middleware('requestId', around(r, 0.1)),
          edge.middleware('secureHeaders', around(r, 0.2)),
          edge.middleware('cache', around(r, 0.3)),
          edge.handler('getRates', around(r, 0.5), [
            edge.redis('GET rates:thb', around(r, 1.6)),
            ...(miss
              ? [
                  edge.external('GET fx.example/latest', around(r, 130, 0.3)),
                  edge.redis('SETEX rates:thb', around(r, 1.4)),
                ]
              : []),
          ]),
        ]),
      }
    },
  },
  {
    id: 'wallet-refresh',
    method: 'POST',
    path: '/v1/sessions/refresh',
    service: 'edge-bff',
    via: ['edge-bff'],
    weight: 9,
    build: ({ r, label }) => {
      const expired = r() < 0.09
      return {
        status: expired ? 401 : 200,
        root: edge.request(label, around(r, 0.4), [
          edge.middleware('requestId', around(r, 0.1)),
          edge.middleware('secureHeaders', around(r, 0.2)),
          edge.pipe("zValidator('cookie')", around(r, 0.3)),
          edge.handler('refreshSession', around(r, 0.6), [
            edge.redis('GET refresh:token', around(r, 1.5)),
            ...(expired
              ? []
              : [
                  edge.provider('signAccessToken (ES256)', around(r, 1.9)),
                  edge.redis('SET refresh:token', around(r, 1.4)),
                ]),
          ]),
        ]),
      }
    },
  },
  {
    id: 'wallet-kyc',
    method: 'POST',
    path: '/v1/kyc/verify',
    service: 'wallet-api',
    via: ['edge-bff', 'wallet-api', 'risk-engine'],
    weight: 3,
    build: ({ r, label }) =>
      viaEdge(
        r,
        label,
        elysia(
          r,
          label,
          wallet.handler('POST /kyc/verify', around(r, 0.6), [
            wallet.provider('KycService.verify', around(r, 2), [
              wallet.external('POST risk-engine/identity', around(r, 2), [
                spring(
                  r,
                  'POST /identity',
                  risk.handler('IdentityController.verify', around(r, 0.6), [
                    risk.provider('IdentityService.verify', around(r, 6), [
                      risk.external('POST ocr.example/id-card', around(r, 620, 0.25)),
                      risk.sql(
                        'INSERT INTO identity_checks (account_id, result) VALUES ($1, $2)',
                        around(r, 6),
                      ),
                    ]),
                  ]),
                ),
              ]),
            ]),
          ]),
          true,
        ),
        200,
        true,
      ),
  },
  {
    id: 'job-payout',
    method: 'JOB',
    path: 'payout-events',
    service: 'settlement',
    via: ['settlement'],
    weight: 6,
    build: ({ r, label }) => {
      const fail = r() < 0.02
      return {
        status: fail ? 500 : 200,
        root: settle.request(label, around(r, 0.8), [
          settle.handler(
            'PayoutListener.onMessage',
            around(r, 1.5),
            [
              settle.provider('PayoutService.apply', around(r, 6), [
                settle.sql('SELECT * FROM payouts WHERE id = $1', around(r, 5)),
                settle.external('POST bank.example/transfers', around(r, 280, 0.3)),
                settle.sql("UPDATE payouts SET status = 'sent' WHERE id = $1", around(r, 6)),
              ]),
            ],
            fail ? { error: raise(ERRORS.kafka, r) } : {},
          ),
        ]),
      }
    },
  },
]

export const kapao: ProjectDef = {
  id: 'kapao-wallet',
  name: 'Kapao Wallet',
  description: 'กระเป๋าเงินดิจิทัล',
  seed: 4_112_026,
  requests: 12_000,
  services: {
    'edge-bff': { framework: 'hono', version: 'v2.7.3', kind: 'http' },
    'wallet-api': { framework: 'elysia', version: 'v1.11.4', kind: 'http' },
    ledger: { framework: 'gin', version: 'v0.9.4', kind: 'http' },
    'risk-engine': { framework: 'spring', version: 'v4.5.2', kind: 'http' },
    settlement: { framework: 'spring', version: 'v2.2.0', kind: 'worker' },
  },
  deploys: [
    {
      id: 'wallet-api-1-12-0',
      service: 'wallet-api',
      version: 'v1.12.0',
      previousVersion: 'v1.11.4',
      ts: bangkok('2026-12-23T18:30:00'),
      commit: '41d0c8e',
      message: 'perf(transactions): switch to keyset pagination',
      author: 'mint',
      filesChanged: ['src/modules/transaction/transaction.service.ts', 'src/modules/transaction/model.ts'],
    },
    {
      id: 'risk-engine-4-6-0',
      service: 'risk-engine',
      version: 'v4.6.0',
      previousVersion: 'v4.5.2',
      ts: bangkok('2026-12-24T08:20:00'),
      commit: 'a97f3b1',
      message: 'feat(risk): screen every transfer against live sanctions list',
      author: 'thee',
      filesChanged: [
        'src/main/java/com/kapao/risk/RiskService.java',
        'src/main/java/com/kapao/risk/sanctions/SanctionsClient.java',
        'src/main/resources/application.yml',
      ],
    },
  ],
  routes,
  alerts: [
    {
      id: 'rule-transfer-p95',
      name: 'โอนเงินช้า',
      metric: 'p95',
      routeId: 'wallet-transfer',
      threshold: 250,
      windowMinutes: 15,
      channel: 'webhook',
      target: 'https://hooks.example.com/kapao-oncall',
      enabled: true,
    },
    {
      id: 'rule-topup-errors',
      name: 'เติมเงินไม่สำเร็จ',
      metric: 'errorRate',
      routeId: 'wallet-topup',
      threshold: 10,
      windowMinutes: 60,
      channel: 'email',
      target: 'oncall@example.com',
      enabled: true,
    },
    {
      id: 'rule-wallet-new-error',
      name: 'พบข้อผิดพลาดใหม่',
      metric: 'newError',
      routeId: 'all',
      threshold: 1,
      windowMinutes: 120,
      channel: 'webhook',
      target: 'https://hooks.example.com/kapao-oncall',
      enabled: true,
    },
  ],
}
