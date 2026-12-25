import { expect, test } from 'bun:test'
import onBun from './corpus.bun.json'
import onNode from './corpus.node.json'
import { scoreGrouping } from './score'
import { vitthas } from './strategies'

/** ต่ำกว่าผลที่วัดได้เล็กน้อย แก้กฎการจัดกลุ่มแล้วแย่ลงจะรู้ทันที */
test.each([
  ['Node.js', onNode],
  ['Bun', onBun],
])('จัดกลุ่มข้อผิดพลาดจริงจาก %s ได้ถูกต้อง โดยแทบไม่รวมคนละปัญหาไว้ด้วยกัน', (_runtime, corpus) => {
  const { precision, recall } = scoreGrouping(corpus, vitthas)
  expect(precision).toBeGreaterThan(0.96)
  expect(recall).toBeGreaterThan(0.9)
})

test('คะแนนเห็นทั้งการรวมผิดและแยกผิด', () => {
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
