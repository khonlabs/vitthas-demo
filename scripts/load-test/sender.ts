import { API_KEY_HEADER } from '@vitthas/semantics'
import { createGenerator, SCENARIO_NOW, SCENARIOS, toOtlp } from '@vitthas/simulator'

const scenario = SCENARIOS[0]!
/** SDK ปกติรวม span แล้วส่งทุก 5 วินาที แต่ละบริการจึงมาถึงห่างกันได้ถึงเท่านี้ */
const EXPORT_INTERVAL_MS = 5_000
/** ใกล้เคียงกับชุดละ 512 span ของ SDK */
const BATCH_TRACES = 35

export type Target = { endpoint: string; apiKeys: string[] }

/** ตัวส่งที่ทำเหมือน SDK จริง: แต่ละบริการส่งคนละรอบ ลองใหม่เมื่อถูกปฏิเสธ และบางครั้งส่งซ้ำ */
export function createSender({ endpoint, apiKeys }: Target, { splitServices = false, resendRatio = 0 } = {}) {
  const generator = createGenerator(scenario, crypto.getRandomValues(new Uint32Array(1))[0])
  const pending = new Set<Promise<void>>()
  const totals = { traces: 0, refused: 0 }

  async function post(apiKey: string, body: string): Promise<void> {
    const headers = { 'content-type': 'application/json', [API_KEY_HEADER]: apiKey }
    // สายขาดกลางคันแปลว่าไม่รู้ว่าถึงหรือไม่ SDK จริงส่งชุดเดิมใหม่ ตัวรับต้องไม่นับซ้ำ
    const response = await fetch(`${endpoint}/v1/traces`, { method: 'POST', headers, body }).catch(() => null)
    await response?.arrayBuffer()
    if (response?.ok) return
    if (response && response.status !== 503) throw new Error(`ตัวรับตอบ ${response.status}`)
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
    /** ส่งด้วยอัตราคงที่ แล้วรอจนทุกชุดถูกรับ */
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
