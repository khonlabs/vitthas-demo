import { expect, test } from 'bun:test'
import { assignmentsOf, TASK_SETS } from './plan'

const EIGHT = Array.from({ length: 8 }, (_, i) => assignmentsOf(i + 1))

test('everyone solves all four problems, two with each tool', () => {
  const incidents = [...TASK_SETS.A, ...TASK_SETS.B].map(({ incident }) => incident).toSorted()
  for (const tasks of EIGHT) {
    expect(tasks.map(({ incident }) => incident).toSorted()).toEqual(incidents)
    expect(tasks.filter(({ tool }) => tool === 'log')).toHaveLength(2)
  }
})

test('eight participants cover every problem with every tool at every position once', () => {
  const seen = EIGHT.flatMap((tasks) => tasks.map(({ incident, tool }, i) => `${incident} ${tool} ${i}`))
  expect(new Set(seen).size).toBe(4 * 2 * 4)
  expect(seen).toHaveLength(32)
})
