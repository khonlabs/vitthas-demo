import { check } from 'k6'
import exec from 'k6/execution'
import http from 'k6/http'

/*
 * Hits every route in ROUTES at once. With RATE, each route gets a constant rate however slowly the app answers.
 * Without it, the app is kept as busy as it can be.
 */

/* global __ENV */
const { TARGET, ROUTES, SECONDS, RATE, TOKEN } = __ENV
const routes = ROUTES.split(',')
const duration = `${SECONDS}s`

const load = RATE
  ? { executor: 'constant-arrival-rate', rate: Number(RATE), duration, preAllocatedVUs: 50, maxVUs: 200 }
  : { executor: 'constant-vus', vus: 32, duration }

const latencyOf = (route) => `http_req_duration{scenario:${route}}`

export const options = {
  scenarios: Object.fromEntries(routes.map((route) => [route, load])),
  summaryTrendStats: ['avg', 'p(50)', 'p(95)', 'p(99)'],
  // k6 only breaks results down by route for metrics that have a threshold.
  thresholds: Object.fromEntries(routes.map((route) => [latencyOf(route), ['max>=0']])),
  discardResponseBodies: true,
}

const headers = { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }

/** Spreads over all the data, in the same order every time. */
const pick = (size) => ((exec.scenario.iterationInTest * 7919) % size) + 1

const newOrder = () =>
  JSON.stringify({
    customerId: pick(5_000),
    items: [
      { productId: pick(10_000), quantity: 1 },
      { productId: pick(9_973), quantity: 2 },
    ],
  })

const REQUESTS = {
  ping: () => http.get(`${TARGET}/ping`),
  product: () => http.get(`${TARGET}/products/${pick(10_000)}`, { headers }),
  order: () => http.get(`${TARGET}/orders/${pick(20_000)}`, { headers }),
  create: () => http.post(`${TARGET}/orders`, newOrder(), { headers }),
}

export default function () {
  check(REQUESTS[exec.scenario.name](), { succeeded: ({ status }) => status === 200 || status === 201 })
}

export function handleSummary({ metrics }) {
  const { http_reqs: requests, checks, dropped_iterations: dropped } = metrics
  const latency = (route) => {
    const { avg, 'p(50)': p50, 'p(95)': p95, 'p(99)': p99 } = metrics[latencyOf(route)].values
    return { mean: avg, p50, p95, p99 }
  }
  return {
    stdout: JSON.stringify({
      requests: requests.values.count,
      perSecond: requests.values.rate,
      failed: checks.values.fails + (dropped?.values.count ?? 0),
      latencyMs: Object.fromEntries(routes.map((route) => [route, latency(route)])),
    }),
  }
}
