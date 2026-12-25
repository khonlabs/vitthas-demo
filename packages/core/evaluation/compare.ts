/**
 * Compares the accuracy of our grouping with common approaches. Prints Markdown tables.
 *
 *   bun run eval:fingerprint
 */
import onBun from './corpus.bun.json'
import onNode from './corpus.node.json'
import { type Occurrence, scoreGrouping } from './score'
import { STRATEGIES, vitthas } from './strategies'

/** Our method was tuned by looking at this app only, so the other apps show how well it works on code it has never seen */
const TUNED_ON = 'shop'

const percent = (ratio: number) => `${(ratio * 100).toFixed(1)}%`

function compare(title: string, occurrences: Occurrence[]) {
  const { defects } = scoreGrouping(occurrences, vitthas)
  const rows = Object.entries(STRATEGIES).map(([name, groupOf]) => {
    const { precision, recall, f1, groups } = scoreGrouping(occurrences, groupOf)
    return `| ${[name, percent(precision), percent(recall), percent(f1), groups].join(' | ')} |`
  })
  console.log(`${title}: ${occurrences.length} occurrences from ${defects} causes\n`)
  console.log('| Method | Precision | Recall | F1 | Groups |\n| --- | --- | --- | --- | --- |')
  console.log(`${rows.join('\n')}\n`)
}

for (const [runtime, corpus] of Object.entries({ 'Node.js': onNode, Bun: onBun })) {
  compare(
    `${runtime}, apps not used for tuning`,
    corpus.filter(({ app }) => app !== TUNED_ON),
  )
  compare(`${runtime}, all apps`, corpus)
  const { split, mixed } = scoreGrouping(corpus, vitthas)
  console.log(`One cause split into several groups: ${split.join(', ')}`)
  console.log(`Different causes merged together: ${mixed.join(', ')}\n`)
}
