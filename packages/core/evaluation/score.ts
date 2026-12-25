/** ข้อผิดพลาดหนึ่งครั้งที่รู้คำตอบว่าเกิดจากสาเหตุไหน เก็บจากแอปจริงด้วย `tests/fingerprint/capture.ts` */
export type Occurrence = {
  app: string
  version: string
  /** สาเหตุที่แท้จริง */
  defect: string
  route: string
  type: string
  message: string
  stacktrace: string
}

export type Score = {
  /** จากคู่ที่ระบบบอกว่าเป็นปัญหาเดียวกัน ถูกกี่ส่วน ต่ำคือรวมคนละปัญหาไว้ด้วยกัน */
  precision: number
  /** จากคู่ที่เป็นปัญหาเดียวกันจริง ระบบจับได้กี่ส่วน ต่ำคือแยกปัญหาเดียวเป็นหลายกลุ่ม */
  recall: number
  f1: number
  defects: number
  groups: number
  /** สาเหตุที่แตกเป็นหลายกลุ่ม */
  split: string[]
  /** กลุ่มที่มีหลายสาเหตุปนกัน */
  mixed: string[]
}

const pairs = (n: number) => (n * (n - 1)) / 2
const pairsWithin = (groups: Map<string, unknown[]>) =>
  [...groups.values()].reduce((sum, members) => sum + pairs(members.length), 0)

/** เทียบเป็นคู่ เพราะนับแค่จำนวนกลุ่มจะไม่เห็นเมื่อรวมผิดกับแยกผิดหักล้างกัน */
export function scoreGrouping(occurrences: Occurrence[], groupOf: (occurrence: Occurrence) => string): Score {
  const defectOf = ({ app, defect }: Occurrence) => `${app}/${defect}`
  const keyOf = (occurrence: Occurrence) => `${occurrence.app}/${groupOf(occurrence)}`
  const defects = Map.groupBy(occurrences, defectOf)
  const groups = Map.groupBy(occurrences, keyOf)
  const both = Map.groupBy(occurrences, (occurrence) => `${defectOf(occurrence)} ${keyOf(occurrence)}`)

  const precision = pairsWithin(both) / pairsWithin(groups)
  const recall = pairsWithin(both) / pairsWithin(defects)
  return {
    precision,
    recall,
    f1: (2 * precision * recall) / (precision + recall),
    defects: defects.size,
    groups: groups.size,
    split: [...defects].filter(([, own]) => new Set(own.map(keyOf)).size > 1).map(([defect]) => defect),
    mixed: [...groups.values()]
      .map((own) => [...new Set(own.map(defectOf))])
      .filter((causes) => causes.length > 1)
      .map((causes) => causes.join(' + ')),
  }
}
