/*
 * Each entry is one cause to fix, with every way to trigger it. This is the right answer for grouping.
 * The same cause reached in several ways or with different values has to be one group. Different causes must not mix, even with the same message.
 */

type Call = { method: 'GET' | 'POST'; path: string; body?: unknown; headers?: Record<string, string> }
type Samples = Record<string, ((random: Random) => Call)[]>

const get = (path: string, headers?: Call['headers']): Call => ({ method: 'GET', path, headers })
const post = (path: string, body: unknown = {}): Call => ({ method: 'POST', path, body })

/** The same seed gives the same values, so capturing again shows only real changes */
export function createRandom(seed: number) {
  let state = seed
  const next = () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296
    return state / 4_294_967_296
  }
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1))
  const pick = <T>(items: readonly T[]) => items[int(0, items.length - 1)]!
  const chars = (alphabet: string, length: number) =>
    Array.from({ length }, () => alphabet[int(0, alphabet.length - 1)]).join('')
  const lower = 'abcdefghijklmnopqrstuvwxyz0123456789'
  return {
    int,
    pick,
    chars,
    id: (prefix: string) => `${prefix}_${chars(lower, 10)}`,
    letters: (length: number) => chars('abcdefghjkmnpqrstvwxyz', length),
    uuid: () => [8, 4, 4, 4, 12].map((n) => chars('0123456789abcdef', n)).join('-'),
    ulid: () => `01J${chars('0123456789ABCDEFGHJKMNPQRSTVWXYZ', 23)}`,
    date: () => `2026-${pick(['01', '05', '11'])}-${pick(['03', '14', '28'])}`,
    username: () => pick(['somchai', 'malee.k', 'nong_ploy', 'John Smith', 'anan99', 'ปรีชา']),
  }
}
export type Random = ReturnType<typeof createRandom>

const item = (r: Random, extra: object = {}) => ({
  sku: `TS-${r.int(100, 999)}`,
  price: r.int(50, 900),
  quantity: 1,
  ...extra,
})
const cart = (r: Random, extra: object = {}) => ({
  id: r.id('ord'),
  owner: r.uuid(),
  items: [item(r)],
  ...extra,
})

const shop: Samples = {
  'coupon-missing': [
    (r) => post('/orders', cart(r, { coupon: r.letters(6).toUpperCase() })),
    (r) => post('/cart/preview', cart(r, { coupon: r.letters(6).toUpperCase() })),
  ],
  'item-without-options': [(r) => post('/cart/shipping', cart(r))],
  'installment-digits': [
    (r) => post('/installments', { total: r.int(1000, 9000), months: r.pick([18, 24, 36]) }),
  ],
  'order-not-found': [(r) => get(`/orders/${r.id('ord')}`), (r) => post(`/orders/${r.id('ord')}/cancel`)],
  'cart-without-owner': [(r) => post('/orders', cart(r, { owner: undefined }))],
  'cart-closed': [(r) => post('/orders', cart(r, { status: 'closed' }))],
  'merge-other-owner': [(r) => post('/cart/merge', { from: cart(r), into: cart(r) })],
  'archive-not-empty': [(r) => post('/cart/archive', cart(r))],
  'out-of-stock': [
    (r) =>
      post(
        '/orders',
        cart(r, {
          items: [
            item(r, {
              sku: r.pick(['TS-RED-XL', 'MUG-01', 'cap_blue', 'SKU 4471']),
              quantity: r.int(11, 40),
            }),
          ],
        }),
      ),
  ],
  'email-taken': [() => post('/users', { email: 'taken@example.com' })],
  'user-id-not-uuid': [
    (r) => get(`/users/${r.pick(['me', r.letters(5), String(r.int(1, 999)), 'undefined'])}`),
  ],
  'coupon-table-missing': [(r) => get(`/users/${r.uuid()}/coupons`)],
  'negative-total': [(r) => post('/orders', cart(r, { items: [item(r, { price: -r.int(5, 90) })] }))],
  'no-subscription': [(r) => get(`/premium/${encodeURIComponent(r.username())}`)],
  'settings-not-json': [
    (r) =>
      post('/settings', {
        raw: r.pick(['oops', '<html><body>502</body></html>', `theme=${r.letters(4)}`, '{"a":']),
      }),
  ],
  'tracking-upstream': [(r) => get(`/orders/${r.id('ord')}/tracking?status=${r.pick([500, 502, 503])}`)],
  'stock-upstream': [(r) => get(`/stock?status=${r.pick([500, 502, 503])}`)],
  'recommendation-unreachable': [() => get('/recommendations')],
  'report-database-down': [() => get('/reports/best'), () => get('/reports/slow')],
  'image-missing': [(r) => get(`/images/${r.letters(8)}-${r.int(1, 99)}.png`)],
  'breadcrumb-loop': [(r) => get(`/breadcrumb/${r.letters(5)}`)],
  'expiry-invalid': [(r) => get(`/expiry/${r.pick(['tomorrow', '2026-13-40', '32-12-2026'])}`)],
  'search-symbols': [
    (r) => get(`/search/${encodeURIComponent(`${r.pick(['เสื้อ', 'หมวก', 'mug'])}${r.int(1, 99)}`)}`),
  ],
  'wishlist-without-session': [() => get('/me/wishlist')],
  'reviews-without-session': [() => get('/me/reviews')],
}

const booking: Samples = {
  'guest-age-as-text': [
    (r) =>
      post('/bookings', {
        roomId: r.id('room'),
        guests: [
          ...Array.from({ length: r.int(0, 4) }, () => ({ name: 'A', age: 30 })),
          { name: 'B', age: '30' },
        ],
      }),
  ],
  'token-expired': [() => post('/session', { token: EXPIRED_TOKEN })],
  'token-forged': [() => post('/session', { token: FORGED_TOKEN })],
  'redis-unreachable': [(r) => get(`/session/${r.letters(8)}`)],
  'session-expired': [(r) => post(`/session/xk_${r.letters(8)}/touch`)],
  'rate-missing': [
    (r) => get(`/quote/${r.pick(['deluxe', 'suite', 'family'])}`),
    (r) => get(`/compare/${r.pick(['deluxe', 'suite', 'family'])}`),
  ],
  'room-taken': [(r) => post('/reserve', { room: r.int(100, 900), from: r.date(), to: r.date() })],
  'unpaid-balance': [
    (r) =>
      post('/checkout', {
        guest: r.pick(['Somchai Jaidee', 'Malee', 'Anan Srisuk']),
        amount: r.int(1, 9_999_999) / 100,
      }),
  ],
  'move-without-room': [(r) => post('/move', { guestId: r.id('gst') })],
  'move-without-guest': [(r) => post('/move', { roomId: r.id('room') })],
  'rate-as-text': [(r) => post('/receipt', { rate: String(r.int(100, 900)) })],
  'time-zone-unknown': [(r) => get(`/time?zone=${r.pick(['Asia/Bangkokk', 'Bangkok', 'GMT+7:00x'])}`)],
  'reservation-conflict': [(r) => post('/merge', { a: r.ulid(), b: r.ulid() })],
  'csv-not-built': [() => get('/export/csv')],
  'pdf-not-built': [() => get('/export/pdf')],
  'channel-timeout': [(r) => get(`/channels/${r.int(3000, 3100)}`)],
  'partner-down': [(r) => get(`/hotels/${r.int(1, 9999)}?lang=${r.pick(['th', 'en'])}`)],
  'partner-slow': [() => get('/slow')],
  'snapshot-circular': [(r) => get(`/snapshot/${r.int(1, 999)}`)],
}

const wallet: Samples = {
  'account-not-found': [(r) => get(`/accounts/${r.uuid()}`), (r) => get(`/accounts/${r.uuid()}/statement`)],
  'page-not-number': [(r) => get(`/accounts/${r.letters(3)}/page`)],
  'scope-missing': [
    (r) =>
      get(`/accounts/${r.uuid()}`, {
        'x-scope': 'none',
        'x-client': `${r.pick(['pos', 'mobile-app', 'batch'])}`,
      }),
  ],
  'deposit-too-large': [(r) => post('/accounts/deposit', { amount: String(r.int(3, 9) * 1_000_000_000) })],
  'version-mismatch': [
    (r) => post('/accounts/rename', { id: r.uuid(), version: r.int(1, 9), current: r.int(10, 20) }),
  ],
  'profile-missing': [(r) => post('/accounts/currency', { id: r.uuid(), balance: r.int(1, 99) })],
  'ledger-unreachable': [() => get('/accounts/ledger')],
  'sync-gave-up': [() => get('/accounts/sync')],
  'insufficient-funds': [
    (r) => post('/transfers', { balance: r.int(1, 99), amount: r.int(100, 9999) }),
    (r) => post('/transfers/schedule', { balance: r.int(1, 99), amount: r.int(100, 9999) }),
  ],
  'daily-limit': [
    (r) => get(`/transfers/limit/${encodeURIComponent(`+668${r.int(10_000_000, 99_999_999)}`)}`),
  ],
  'currency-unsupported': [(r) => get(`/transfers/fee/${r.pick(['XBT', 'USD', 'JPY'])}`)],
  'duplicate-key': [(r) => get(`/transfers/duplicate/${r.pick([r.uuid(), r.letters(16), r.id('idem')])}`)],
  'notify-gave-up': [() => get('/transfers/notify')],
  'all-banks-failed': [() => get('/transfers/bank')],
  'rates-upstream': [(r) => get(`/partners/rates/${r.pick([500, 502, 503])}`)],
  'kyc-upstream': [(r) => get(`/partners/kyc/${r.pick([500, 502, 503])}`)],
  'no-transfers': [() => get('/transfers/latest')],
}

/** Signed with the app's secret but expired since 2020, and one signed with another secret */
const sign = (payload: object, secret: string) => {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const body = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}`
  return `${body}.${new Bun.CryptoHasher('sha256', secret).update(body).digest('base64url')}`
}
const EXPIRED_TOKEN = sign({ sub: 'guest', exp: 1_577_836_800 }, 'booking-secret')
const FORGED_TOKEN = sign({ sub: 'guest' }, 'someone-else')

export const APPS = { shop, booking, wallet }
