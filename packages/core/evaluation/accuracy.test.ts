import { expect, test } from 'bun:test'
import onBun from './corpus.bun.json'
import onNode from './corpus.node.json'
import { scoreGrouping } from './score'
import { vitthas } from './strategies'

/** Slightly below the measured results, so a change that makes grouping worse shows up at once */
test.each([
  ['Node.js', onNode],
  ['Bun', onBun],
])('groups real errors from %s correctly and hardly ever merges different issues', (_runtime, corpus) => {
  const { precision, recall } = scoreGrouping(corpus, vitthas)
  expect(precision).toBeGreaterThan(0.96)
  expect(recall).toBeGreaterThan(0.9)
})

test('the score shows both wrong merges and wrong splits', () => {
  const occurrence = (defect: string, message: string) => ({
    app: 'a',
    version: '1',
    route: '',
    type: 'Error',
    stacktrace: '',
    defect,
    message,
  })
  const mixed = [occurrence('x', '1'), occurrence('x', '1'), occurrence('y', '1')]
  expect(scoreGrouping(mixed, (o) => o.message)).toMatchObject({ precision: 1 / 3, recall: 1, groups: 1 })
  const split = [occurrence('x', '1'), occurrence('x', '1'), occurrence('x', '2')]
  expect(scoreGrouping(split, (o) => o.message)).toMatchObject({ precision: 1, recall: 1 / 3, groups: 2 })
})
