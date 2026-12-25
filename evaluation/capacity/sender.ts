import { API_KEY_HEADER } from '@vitthas/semantics'
import { createGenerator, SCENARIO_NOW, SCENARIOS, toOtlp } from '@vitthas/simulator'

declare const self: Worker

/** Close to the SDK's batches of 512 spans. */
const BATCH_TRACES = 35

export type SendRequest = { endpoint: string; apiKey: string; tracesPerSecond: number; seconds: number }
export type SendResult = { traces: number; spans: number; refused: number; latenciesMs: number[] }
export type SenderMessage = { ready: true } | { result: SendResult }

const scenario = SCENARIOS[0]!

/** Builds and compresses everything first, so sending takes almost no CPU. No trace id repeats. */
function prepare({ tracesPerSecond, seconds }: SendRequest) {
  const generator = createGenerator(scenario, crypto.getRandomValues(new Uint32Array(1))[0])
  const shift = Date.now() - SCENARIO_NOW
  return Array.from({ length: Math.round((tracesPerSecond * seconds) / BATCH_TRACES) }, () => {
    const traces = Array.from({ length: BATCH_TRACES }, () => generator.trace(SCENARIO_NOW))
    return {
      spans: traces.reduce((sum, trace) => sum + trace.spans.length, 0),
      body: Bun.gzipSync(JSON.stringify(toOtlp(scenario, traces, shift))),
    }
  })
}

/** Sends on schedule however slowly ingest answers. Refused batches are not retried: a refusal already means overload. */
async function send({ endpoint, apiKey, seconds }: SendRequest, batches: ReturnType<typeof prepare>) {
  const result: SendResult = { traces: 0, spans: 0, refused: 0, latenciesMs: [] }
  const headers = {
    'content-type': 'application/json',
    'content-encoding': 'gzip',
    [API_KEY_HEADER]: apiKey,
  }
  const startedAt = performance.now()
  const deliveries = batches.map(async ({ body, spans }, i) => {
    await Bun.sleep(startedAt + (i * seconds * 1000) / batches.length - performance.now())
    const sentAt = performance.now()
    const response = await fetch(`${endpoint}/v1/traces`, { method: 'POST', headers, body })
    await response.arrayBuffer()
    result.latenciesMs.push(performance.now() - sentAt)
    if (!response.ok) result.refused++
    else {
      result.traces += BATCH_TRACES
      result.spans += spans
    }
  })
  await Promise.all(deliveries)
  return result
}

let request: SendRequest
let batches: ReturnType<typeof prepare>

/** The first message says what to send, the second says start, so every sender starts together. */
self.onmessage = async ({ data }: MessageEvent<SendRequest | 'start'>) => {
  if (data !== 'start') {
    request = data
    batches = prepare(data)
    self.postMessage({ ready: true } satisfies SenderMessage)
    return
  }
  self.postMessage({ result: await send(request, batches) } satisfies SenderMessage)
}
