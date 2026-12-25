import { API_KEY_HEADER } from '@vitthas/semantics'
import { createGenerator, SCENARIO_NOW, SCENARIOS, toOtlp } from '@vitthas/simulator'

const scenario = SCENARIOS[0]!
/** A normal SDK batches spans and sends every 5 seconds, so services can arrive this far apart */
const EXPORT_INTERVAL_MS = 5_000
/** Close to the 512 spans per batch of an SDK */
const BATCH_TRACES = 35

export type Target = { endpoint: string; apiKeys: string[] }

/** A sender that acts like a real SDK: each service sends on its own schedule, retries when refused and sometimes sends twice */
export function createSender({ endpoint, apiKeys }: Target, { splitServices = false, resendRatio = 0 } = {}) {
  const generator = createGenerator(scenario, crypto.getRandomValues(new Uint32Array(1))[0])
  const pending = new Set<Promise<void>>()
  const totals = { traces: 0, refused: 0 }

  async function post(apiKey: string, body: string): Promise<void> {
    const headers = { 'content-type': 'application/json', [API_KEY_HEADER]: apiKey }
    // A connection lost halfway leaves it unknown whether the data arrived. A real SDK sends the batch again, and the receiver must not count it twice.
    const response = await fetch(`${endpoint}/v1/traces`, { method: 'POST', headers, body }).catch(() => null)
    await response?.arrayBuffer()
    if (response?.ok) return
    if (response && response.status !== 503) throw new Error(`The receiver answered ${response.status}`)
    if (response) totals.refused++
    await Bun.sleep(Number(response?.headers.get('retry-after') ?? 1) * 1000)
    return post(apiKey, body)
  }

  async function deliver(body: string) {
    if (splitServices) await Bun.sleep(Math.random() * EXPORT_INTERVAL_MS)
    await Promise.all(
      apiKeys.map(async (apiKey) => {
        await post(apiKey, body)
        if (Math.random() < resendRatio) await post(apiKey, body)
      }),
    )
  }

  function sendBatch(size: number) {
    const traces = Array.from({ length: size }, () => generator.trace(SCENARIO_NOW))
    const { resourceSpans } = toOtlp(scenario, traces, Date.now() - SCENARIO_NOW)
    totals.traces += size
    const bodies = splitServices ? resourceSpans.map((service) => [service]) : [resourceSpans]
    for (const body of bodies) {
      const delivery = deliver(JSON.stringify({ resourceSpans: body }))
      pending.add(delivery)
      void delivery.finally(() => pending.delete(delivery))
    }
  }

  return {
    totals,
    /** Sends at a constant rate, then waits until every batch is accepted */
    async run(tracesPerSecond: number, seconds: number) {
      const TICKS = 10
      const startedAt = Date.now()
      for (let tick = 0; tick < seconds * TICKS; tick++) {
        await Bun.sleep(startedAt + (tick * 1000) / TICKS - Date.now())
        for (let left = Math.round(tracesPerSecond / TICKS); left > 0; left -= BATCH_TRACES)
          sendBatch(Math.min(left, BATCH_TRACES))
      }
      await Promise.all(pending)
    },
  }
}
