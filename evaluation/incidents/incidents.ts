import type { IssueKind } from '@vitthas/contracts'

export type Service = 'catalog' | 'orders'

/** One code change that ships. The message says what its author meant to do, not what it breaks. */
export type Change = { service: Service; patch: string; message: string }

/** What the system has to report. Without `blames` the problem does not come from a deploy. */
export type Expected = {
  kind: IssueKind
  route: string
  /** The service the issue is recorded under. */
  service: Service
  blames?: Service
  /** Errors are named after their type instead of their route. */
  errorType?: string
}

export type Incident = {
  id: string
  /** The answer key, for the system's findings and for the answers of study participants. */
  cause: string
  expected: Expected[]
} & ({ change: Change } | { providerFault: 'slow' | 'failing' })

/** Changes that make nothing worse. They ship before and after every incident, and detection must not blame them. */
export const HARMLESS: Record<Service, [Change, Change]> = {
  orders: [
    { service: 'orders', patch: 'orders-round-amount', message: 'Round the charge to two decimals' },
    { service: 'orders', patch: 'orders-hide-framework', message: 'Stop naming the framework in a header' },
  ],
  catalog: [
    {
      service: 'catalog',
      patch: 'catalog-cache-list',
      message: 'Let browsers cache the product list for 30 seconds',
    },
    { service: 'catalog', patch: 'catalog-in-stock', message: 'Say whether a product is in stock' },
  ],
}

export const INCIDENTS: Incident[] = [
  {
    id: 'order-history-items',
    cause:
      'The order history loads the items of each order in a loop, so one request sends the same query dozens of times (N+1)',
    change: {
      service: 'orders',
      patch: 'order-history-items',
      message: 'Show the items in the order history',
    },
    expected: [
      { kind: 'latency_regression', route: 'GET /orders', service: 'orders', blames: 'orders' },
      { kind: 'repeated_query', route: 'GET /orders', service: 'orders', blames: 'orders' },
    ],
  },
  {
    id: 'search-descriptions',
    cause:
      'Search also matches the description with a LIKE that no index supports, so the database reads the whole table',
    change: {
      service: 'catalog',
      patch: 'search-descriptions',
      message: 'Search product descriptions too',
    },
    expected: [{ kind: 'latency_regression', route: 'GET /search', service: 'catalog', blames: 'catalog' }],
  },
  {
    id: 'coupon-details',
    cause: 'The coupon is read without checking that it was found, so orders with an expired coupon fail',
    change: {
      service: 'orders',
      patch: 'coupon-details',
      message: 'Return the coupon and discount of an order',
    },
    expected: [
      { kind: 'error_rate_regression', route: 'POST /orders', service: 'orders', blames: 'orders' },
      {
        kind: 'error',
        route: 'POST /orders',
        service: 'orders',
        blames: 'orders',
        errorType: 'TypeError',
      },
    ],
  },
  {
    id: 'hashed-sessions',
    cause:
      'The auth guard computes scrypt, which is slow on purpose, on every request, so every orders route slows down equally',
    change: {
      service: 'orders',
      patch: 'hashed-sessions',
      message: 'Accept session tokens stored as hashes',
    },
    expected: ['GET /orders', 'GET /orders/:id', 'POST /orders'].map((route) => ({
      kind: 'latency_regression',
      route,
      service: 'orders',
      blames: 'orders',
    })),
  },
  {
    id: 'effective-prices',
    cause:
      'catalog reads prices from a history table without an index, so checkout in orders slows down waiting for catalog',
    change: {
      service: 'catalog',
      patch: 'effective-prices',
      message: 'Use the price in effect now from the price history',
    },
    expected: [{ kind: 'latency_regression', route: 'POST /orders', service: 'catalog', blames: 'catalog' }],
  },
  {
    id: 'shipment-status',
    cause:
      'The order page calls the shipping provider on every request, so it waits for an external service before it answers',
    change: {
      service: 'orders',
      patch: 'shipment-status',
      message: 'Show the shipping status of an order',
    },
    expected: [{ kind: 'latency_regression', route: 'GET /orders/:id', service: 'orders', blames: 'orders' }],
  },
  {
    id: 'slow-payments',
    cause: 'The payment provider itself answers more slowly. No deploy is involved',
    providerFault: 'slow',
    expected: [{ kind: 'slow_dependency', route: 'POST /orders', service: 'orders' }],
  },
  {
    id: 'failing-payments',
    cause: 'The payment provider answers 503 now and then. No deploy is involved',
    providerFault: 'failing',
    expected: [{ kind: 'error', route: 'POST /orders', service: 'orders', errorType: 'HttpError' }],
  },
]
