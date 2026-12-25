export type ProviderFault = 'slow' | 'failing' | null

const SLOW_MS = 2_500
const FAILING_RATIO = 0.2

/** External services have a long tail: usually close to the median, sometimes much slower. */
const wait = (medianMs: number) => {
  const normal = Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random())
  return Bun.sleep(medianMs * Math.exp(0.35 * normal))
}

/** Payment and shipping providers that send no traces, like most external services. */
export function startProviders() {
  let fault: ProviderFault = null
  const payments = Bun.serve({
    port: 0,
    async fetch() {
      await wait(fault === 'slow' ? SLOW_MS : 60)
      if (fault === 'failing' && Math.random() < FAILING_RATIO) return new Response(null, { status: 503 })
      return Response.json({ id: `ch_${crypto.randomUUID().slice(0, 8)}` })
    },
  })
  const shipping = Bun.serve({
    port: 0,
    async fetch() {
      await wait(180)
      return Response.json({ status: 'in_transit', carrier: 'Kerry' })
    },
  })
  return {
    // Different host names, so traces and logs can tell them apart.
    env: {
      PAYMENTS_URL: `http://payments.localhost:${payments.port}`,
      SHIPPING_URL: `http://shipping.localhost:${shipping.port}`,
    },
    setFault(next: ProviderFault) {
      fault = next
    },
    stop: () => Promise.all([payments.stop(true), shipping.stop(true)]),
  }
}
