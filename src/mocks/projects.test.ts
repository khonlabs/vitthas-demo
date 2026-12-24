import { describe, expect, test } from 'bun:test'
import { FRAMEWORKS } from '~/lib/frameworks'
import { SpanSchema } from '~/schemas'
import { getOverview } from './db'
import { listErrors } from './errors'
import { PROJECTS } from './projects'
import { dataset, spansOf } from './traces'

/** ปัญหาที่ตั้งใจใส่ไว้ในแต่ละโปรเจกต์ ถ้าปรับข้อมูลจำลองแล้วหายไป demo จะเล่าเรื่องไม่ได้ */
const STORIES: Record<string, string[]> = {
  'talad-shop': ['POST /orders errors', 'GET /orders slower'],
  'kapao-wallet': ['POST /v1/transfers slower'],
  'phak-booking': ['GET /search errors', 'GET /bookings slower', 'PATCH /bookings/{booking} slower'],
  'rian-dee': ['POST /quizzes/{quiz_id}/submit errors', 'GET /courses/{id}/ slower'],
  'song-wai': ['POST /shipments slower'],
  // เคยช้าหลัง web-edge v5.0.0 แต่แก้แล้วใน v5.0.1
  'khao-den': [],
}

test('ใช้ครบทุกเฟรมเวิร์กที่รองรับ', () => {
  const used = new Set(PROJECTS.flatMap((p) => Object.values(p.services).map((s) => s.framework)))
  expect([...used].sort()).toEqual(Object.keys(FRAMEWORKS).sort() as never)
})

describe.each(PROJECTS.map((p) => [p.id, p] as const))('%s', (id, project) => {
  test('พบปัญหาตามที่ออกแบบ', () => {
    const { insights } = getOverview(project, { project: id, range: '6h', service: 'all' })
    expect(insights.map(({ route: r }) => `${r.method} ${r.path} ${r.verdict}`)).toEqual(STORIES[id])
  })

  test('ทุก route ผ่านบริการที่ประกาศไว้ใน via จริง', () => {
    for (const route of project.routes) {
      const seen = new Set(
        dataset(project)
          .traces.filter((t) => t.routeId === route.id)
          .flatMap((t) => [...t.parts.keys()]),
      )
      expect([...seen].sort()).toEqual([...route.via].sort())
    }
  })

  test('span อยู่ในช่วงของแม่ และ self time รวมเท่ากับเวลาทั้งคำขอ', () => {
    for (const { id: traceId, duration } of dataset(project).traces.slice(0, 200)) {
      const spans = SpanSchema.array().parse(spansOf(project, traceId))
      const byId = new Map(spans.map((s) => [s.id, s]))
      for (const s of spans) {
        const parent = s.parentId && byId.get(s.parentId)
        if (parent) expect(s.start + s.duration).toBeLessThanOrEqual(parent.start + parent.duration + 0.01)
      }
      expect(spans.reduce((sum, s) => sum + s.self, 0)).toBeCloseTo(duration, 1)
    }
  })

  test('ข้อผิดพลาดแต่ละชนิดถูกจัดเป็นกลุ่มเดียว', () => {
    const groups = listErrors(project, 'all').map((g) => `${g.type} ${g.thrownIn}`)
    expect(new Set(groups).size).toBe(groups.length)
  })
})
