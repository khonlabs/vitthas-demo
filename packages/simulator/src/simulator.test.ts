import { describe, expect, test } from 'bun:test'
import { createGenerator } from './generate'
import { toOtlp } from './otlp'
import { HOUR, SCENARIO_NOW } from './scenario'
import { SCENARIOS } from './scenarios'

const nameOf = ({ method, path }: { method: string; path: string }) =>
  method === 'JOB' ? path : `${method} ${path}`

describe.each(SCENARIOS.map((s) => [s.name, s] as const))('%s', (_, scenario) => {
  const generator = createGenerator(scenario)
  const traces = generator
    .times(SCENARIO_NOW - 24 * HOUR, SCENARIO_NOW, 2_000)
    .map((ts) => generator.trace(ts))

  test('ทุก route มีคนเรียก และทุกบริการที่ผ่านประกาศไว้แล้ว', () => {
    expect(new Set(traces.map((t) => t.route.id))).toEqual(new Set(scenario.routes.map((r) => r.id)))
    const services = new Set(traces.flatMap((t) => t.spans.map((s) => s.node.service)))
    expect([...services].sort()).toEqual(Object.keys(scenario.services).sort())
  })

  test('เฉลยอ้างถึงบริการ route และเวอร์ชันที่มีอยู่จริง', () => {
    const names = new Set(traces.flatMap((t) => t.spans.map((s) => `${s.node.service} ${s.node.name}`)))
    for (const { service, route, version } of scenario.problems) {
      expect(names).toContain(
        `${scenario.routes.find((r) => nameOf(r) === route)?.service ?? service} ${route}`,
      )
      if (version) expect(scenario.deploys).toContainEqual(expect.objectContaining({ service, version }))
    }
  })

  test('deploy ที่ทำให้เกิดปัญหามีผลให้เห็น', () => {
    const slowest = scenario.routes.map((route) => {
      const own = traces.filter((t) => t.route === route)
      return scenario.deploys.map(({ ts }) => {
        const mean = (part: typeof own) =>
          part.reduce((sum, t) => sum + t.spans[0]!.duration, 0) / (part.length || 1)
        return (
          mean(own.filter((t) => t.spans[0]!.start >= ts)) / mean(own.filter((t) => t.spans[0]!.start < ts))
        )
      })
    })
    expect(Math.max(...slowest.flat().filter(Number.isFinite))).toBeGreaterThan(1.5)
  })
})

test('seed เดิมได้ข้อมูลเดิม และส่งออกเป็น OTLP ที่แยกบริการ', () => {
  const [scenario] = SCENARIOS
  const make = () => toOtlp(scenario!, [createGenerator(scenario!).trace(SCENARIO_NOW)], 0)
  expect(make()).toEqual(make())
  const services = make().resourceSpans.map((r) => r.resource.attributes[0]!.value.stringValue)
  expect(new Set(services).size).toBe(services.length)
})
