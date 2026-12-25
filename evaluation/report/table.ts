import type { Estimate } from '../lib/statistics'

export const table = (header: string[], rows: string[][]) =>
  [header, header.map(() => '---'), ...rows].map((cells) => `| ${cells.join(' | ')} |`).join('\n')

export const number = (value: number, digits = 0) =>
  value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })

export const percent = (value: number) => `${number(value * 100)}%`

/** Mean with its 95% confidence interval. */
export const interval = ({ mean, low, high }: Estimate, digits = 0) =>
  `${number(mean, digits)} (${number(low, digits)} ถึง ${number(high, digits)})`
