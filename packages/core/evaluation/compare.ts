/**
 * เทียบความถูกต้องของการจัดกลุ่มกับวิธีที่ใช้กันทั่วไป พิมพ์เป็นตาราง Markdown สำหรับเล่ม
 *
 *   bun run eval:fingerprint
 */
import onBun from './corpus.bun.json'
import onNode from './corpus.node.json'
import { type Occurrence, scoreGrouping } from './score'
import { STRATEGIES, vitthas } from './strategies'

/** วิธีของเราปรับโดยดูผลจากแอปนี้แอปเดียว ผลของแอปที่เหลือจึงบอกได้ว่าใช้กับโค้ดที่ไม่เคยเห็นได้ดีแค่ไหน */
const TUNED_ON = 'shop'

const percent = (ratio: number) => `${(ratio * 100).toFixed(1)}%`

function compare(title: string, occurrences: Occurrence[]) {
  const { defects } = scoreGrouping(occurrences, vitthas)
  const rows = Object.entries(STRATEGIES).map(([name, groupOf]) => {
    const { precision, recall, f1, groups } = scoreGrouping(occurrences, groupOf)
    return `| ${[name, percent(precision), percent(recall), percent(f1), groups].join(' | ')} |`
  })
  console.log(`${title}: ${occurrences.length} ครั้ง จาก ${defects} สาเหตุ\n`)
  console.log('| วิธี | Precision | Recall | F1 | จำนวนกลุ่ม |\n| --- | --- | --- | --- | --- |')
  console.log(`${rows.join('\n')}\n`)
}

for (const [runtime, corpus] of Object.entries({ 'Node.js': onNode, Bun: onBun })) {
  compare(
    `${runtime} แอปที่ไม่ได้ใช้ปรับวิธี`,
    corpus.filter(({ app }) => app !== TUNED_ON),
  )
  compare(`${runtime} ทุกแอป`, corpus)
  const { split, mixed } = scoreGrouping(corpus, vitthas)
  console.log(`สาเหตุเดียวแต่แยกเป็นหลายกลุ่ม: ${split.join(', ')}`)
  console.log(`คนละสาเหตุแต่ปนกัน: ${mixed.join(', ')}\n`)
}
