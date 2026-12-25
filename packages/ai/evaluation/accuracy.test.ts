import { expect, test } from 'bun:test'
import { recordings } from './corpus'
import { answeredIn, CHECKS, caughtBy, fabricate } from './score'

const recorded = recordings()
const vitthas = CHECKS['**Vitthas**']!

/** Slightly below the measured results, so a change that weakens the check shows up at once */
test.each([
  ['a number off by half', 0.95],
  ['seconds instead of milliseconds', 0.95],
  ['a version that is not in the evidence', 1],
  ['a file that is not in the evidence', 1],
  ['the wrong piece of evidence', 0.9],
  ['evidence that does not exist', 1],
])('a real answer changed to have %s is dropped', (kind, minimum) => {
  const cases = fabricate(recorded, kind)
  expect(cases.length).toBeGreaterThan(0)
  expect(caughtBy(vitthas, cases) / cases.length).toBeGreaterThanOrEqual(minimum)
})

test.each(recorded.map((recording) => [recording.model, recording] as const))(
  'most answers from %s are kept, so users still get an explanation',
  (_, recording) => {
    const answered = answeredIn(recording)
    const usable = answered.filter(({ review }) => review.supported)
    expect(usable.length / answered.length).toBeGreaterThan(0.8)
  },
)
