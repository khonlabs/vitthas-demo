import { setTimeout as sleep } from 'node:timers/promises'
import { API_KEY_HEADER } from '@vitthas/semantics'
import { createGenerator } from './generate'
import { toOtlp } from './otlp'
import { HOUR, SCENARIO_NOW, type Scenario } from './scenario'

const BATCH_TRACES = 200
const LIVE_TICK_MS = 1_000
const MAX_RETRIES = 30

type Target = { endpoint: string; apiKey: string; signal?: AbortSignal }

async function post({ endpoint, apiKey, signal }: Target, path: string, body: unknown) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(new URL(path, endpoint), {
      method: 'POST',
      headers: { 'content-type': 'application/json', [API_KEY_HEADER]: apiKey },
      body: JSON.stringify(body),
      signal,
    })
    if (response.ok) return
    if (response.status !== 503 || attempt === MAX_RETRIES)
      throw new Error(`${path} ตอบ ${response.status}: ${await response.text()}`)
    // ปฏิบัติตามที่ผู้รับขอเหมือน SDK จริง
    await sleep(Number(response.headers.get('retry-after') ?? 1) * 1000, undefined, { signal })
  }
}

type SimulateOptions = Target & {
  scenario: Scenario
  /** ส่งข้อมูลย้อนหลัง 24 ชั่วโมงกี่ trace */
  requests?: number
  /** ส่งต่อเนื่องตามเวลาจริงหลังข้อมูลย้อนหลังจบ */
  live?: boolean
  seed?: number
  /** เวลาที่ข้อมูลย้อนหลังจบ */
  now?: number
}

/**
 * ส่งระบบจำลองเข้ามาทางเดียวกับแอปจริง คือ OTLP และการแจ้ง deploy ไม่เขียนลงฐานข้อมูลเอง
 * คืนจำนวน trace ย้อนหลังที่ส่ง ผู้เรียกใช้รู้ได้ว่าตัวรับเขียนครบแล้วหรือยัง
 */
export async function simulate({
  scenario,
  requests = scenario.requests,
  live,
  seed,
  now = Date.now(),
  ...target
}: SimulateOptions) {
  // สุ่ม seed ใหม่ทุกครั้ง ส่งซ้ำแล้ว trace id จะไม่ชนกับครั้งก่อน
  const generator = createGenerator(scenario, seed ?? crypto.getRandomValues(new Uint32Array(1))[0])
  const shift = now - SCENARIO_NOW

  for (const { id: _, previousVersion: __, ts, ...deploy } of scenario.deploys)
    await post(target, '/v1/deploys', { ...deploy, deployedAt: new Date(ts + shift).toISOString() })

  const times = generator.times(SCENARIO_NOW - 24 * HOUR, SCENARIO_NOW, requests)
  for (let i = 0; i < times.length; i += BATCH_TRACES) {
    const traces = times.slice(i, i + BATCH_TRACES).map((ts) => generator.trace(ts))
    await post(target, '/v1/traces', toOtlp(scenario, traces, shift))
  }

  const perTick = scenario.requests / ((24 * HOUR) / LIVE_TICK_MS)
  let owed = 0
  while (live && !target.signal?.aborted) {
    await sleep(LIVE_TICK_MS, undefined, { signal: target.signal })
    owed += perTick
    const traces = Array.from({ length: Math.floor(owed) }, () =>
      generator.trace(Date.now() - shift - LIVE_TICK_MS * Math.random()),
    )
    owed -= traces.length
    if (traces.length) await post(target, '/v1/traces', toOtlp(scenario, traces, shift))
  }
  return times.length
}
