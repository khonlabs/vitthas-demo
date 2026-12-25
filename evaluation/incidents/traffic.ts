/** What a customer does. The weight is the share of all requests. */
const ACTIONS: { weight: number; call: (shop: Shop) => Promise<Response> }[] = [
  { weight: 20, call: ({ catalog }) => fetch(`${catalog}/products?page=${integer(200)}`) },
  { weight: 20, call: ({ catalog }) => fetch(`${catalog}/products/${integer(40_000) + 1}`) },
  { weight: 15, call: ({ catalog }) => fetch(`${catalog}/search?q=${pick(SEARCHES)}`) },
  { weight: 15, call: ({ orders }) => fetch(`${orders}/orders`, signedIn()) },
  { weight: 15, call: ({ orders }) => openOrder(orders) },
  { weight: 15, call: ({ orders }) => checkout(orders) },
]
const SEARCHES = ['shirt', 'shoes 1', 'bag', 'lamp 2', 'desk', 'phone 3', 'watch', 'chair 4']
/** A third of the customers with a coupon use an expired one. That order must go through without the discount. */
const COUPONS = ['WELCOME', 'PAYDAY', 'NEWYEAR']
const COUPON_RATIO = 0.3

export type Shop = { catalog: string; orders: string }

const integer = (below: number) => Math.floor(Math.random() * below)
const pick = <T>(items: T[]) => items[integer(items.length)]!

/** Regulars come more often than other customers. */
const customer = () => Math.floor(Math.random() ** 2 * 499) + 1
const signedIn = (id = customer()) => ({
  headers: { authorization: `Bearer session-${id}`, 'content-type': 'application/json' },
})

/** Opens the history first and picks an order from it, but remembers the ids so it does not always hit two routes. */
const seenOrders = new Map<string, { customer: number; id: number }[]>()
async function openOrder(orders: string) {
  const seen = seenOrders.get(orders) ?? []
  if (seen.length < 50) {
    const id = customer()
    const response = await fetch(`${orders}/orders`, signedIn(id))
    const history = (await response.json()) as { id: number }[]
    seen.push(...history.slice(0, 5).map((order) => ({ customer: id, id: order.id })))
    seenOrders.set(orders, seen)
  }
  const order = pick(seen)
  return fetch(`${orders}/orders/${order.id}`, signedIn(order.customer))
}

const checkout = (orders: string) =>
  fetch(`${orders}/orders`, {
    method: 'POST',
    ...signedIn(),
    body: JSON.stringify({
      items: Array.from({ length: integer(3) + 1 }, () => ({
        productId: integer(40_000) + 1,
        quantity: integer(3) + 1,
      })),
      coupon: Math.random() < COUPON_RATIO ? pick(COUPONS) : undefined,
    }),
  })

const choices = ACTIONS.flatMap(({ weight, call }) => Array.from({ length: weight }, () => call))

/** Customers arrive independently and do not wait for each other, so gaps are Poisson. The volume drifts slowly over time. */
export async function runTraffic(shop: Shop, perSecond: number, signal: AbortSignal) {
  const phase = Math.random() * 2 * Math.PI
  while (!signal.aborted) {
    const rate = perSecond * (1 + 0.3 * Math.sin(Date.now() / 300_000 + phase))
    await Bun.sleep((-Math.log(1 - Math.random()) * 1000) / rate)
    // During a deploy the port is closed for a moment, as in production. That customer just sees a failed page.
    void pick(choices)(shop).catch(() => {})
  }
}
