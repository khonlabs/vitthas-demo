/** One error whose real cause is known, collected from real apps by `tests/fingerprint/capture.ts` */
export type Occurrence = {
  app: string
  version: string
  /** The real cause */
  defect: string
  route: string
  type: string
  message: string
  stacktrace: string
}

export type Score = {
  /** Of the pairs the system calls the same issue, the share that is right. Low means different issues are merged. */
  precision: number
  /** Of the pairs that really are the same issue, the share the system finds. Low means one issue is split into several groups. */
  recall: number
  f1: number
  defects: number
  groups: number
  /** Causes split into several groups */
  split: string[]
  /** Groups that mix several causes */
  mixed: string[]
}

const pairs = (n: number) => (n * (n - 1)) / 2
const pairsWithin = (groups: Map<string, unknown[]>) =>
  [...groups.values()].reduce((sum, members) => sum + pairs(members.length), 0)

/** Compares pairs, because counting groups alone hides wrong merges and wrong splits that cancel out */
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
