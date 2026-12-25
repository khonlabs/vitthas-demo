import { join } from 'node:path'
import { Resvg } from '@resvg/resvg-js'
import type { Estimate } from '../lib/statistics'

/** The same font as the thesis. */
const FONT = 'Sarabun'
const INK = '#191919'
const MUTED = '#666666'
const GRID = '#e6e6e6'
const SURFACE = '#ffffff'

const escapeXml = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')

/**
 * resvg draws the letter after a sara am on top of it. Written as its two parts, it looks the same and keeps its width.
 * The first part goes below a tone mark.
 */
const splitSaraAm = (text: string) => text.replace(/([\u0e48-\u0e4b]?)\u0e33/g, '\u0e4d$1\u0e32')

type TextOptions = { size?: number; color?: string; anchor?: 'start' | 'middle' | 'end'; weight?: number }
const text = (
  x: number,
  y: number,
  content: string,
  { size = 14, color = MUTED, anchor = 'start', weight = 400 }: TextOptions = {},
) =>
  `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" fill="${color}" text-anchor="${anchor}" font-weight="${weight}">${escapeXml(splitSaraAm(content))}</text>`

const line = (x1: number, y1: number, x2: number, y2: number, color: string, width = 1, dash = '') =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${width}" ${dash && `stroke-dasharray="${dash}"`}/>`

/** The ring in the background color keeps overlapping dots apart. */
const dot = (x: number, y: number, color: string) =>
  `<circle cx="${x}" cy="${y}" r="6" fill="${color}" stroke="${SURFACE}" stroke-width="2"/>`

/** Ends on a round number with at most five lines. */
function ticksFor(max: number) {
  const rough = max / 4
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((unit) => unit * power).find((unit) => unit >= rough)!
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step)
}

export type Series = { name: string; color: string }

const legend = (series: Series[], x: number, y: number, width: number) =>
  series
    .map(({ name, color }, i) => {
      const left = x + i * width
      return `<rect x="${left}" y="${y - 10}" width="12" height="12" rx="3" fill="${color}"/>${text(left + 18, y, name, { color: INK })}`
    })
    .join('')

const document = (width: number, height: number, content: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="${SURFACE}"/>${content}</svg>`

type BarPanel = { title: string; groups: { label: string; values: Estimate[] }[] }

/** Bars side by side in each group, with 95% confidence intervals. All panels share one axis, so they can be compared. */
export function groupedBars({
  axis,
  series,
  panels,
}: {
  axis: string
  series: Series[]
  panels: BarPanel[]
}) {
  const [barWidth, gap, groupGap, plotHeight, left, top] = [12, 2, 16, 240, 50, 80]
  const groupWidth = series.length * (barWidth + gap) + groupGap
  const panelWidth = panels[0]!.groups.length * groupWidth + groupGap
  const max = Math.max(
    ...panels.flatMap(({ groups }) => groups.flatMap(({ values }) => values.map(({ high }) => high))),
  )
  const ticks = ticksFor(max)
  const y = (value: number) => top + plotHeight * (1 - value / ticks.at(-1)!)
  const width = left + panels.length * panelWidth + 16

  const drawn = panels.map(({ title, groups }, p) => {
    const panelLeft = left + p * panelWidth
    const bars = groups.map(({ label, values }, g) => {
      const groupLeft = panelLeft + groupGap + g * groupWidth
      const columns = values.map(({ mean, low, high }, s) => {
        const x = groupLeft + s * (barWidth + gap)
        const center = x + barWidth / 2
        const radius = Math.min(4, (y(0) - y(mean)) / 2)
        const bar = `<path d="M${x} ${y(0)}V${y(mean) + radius}q0 ${-radius} ${radius} ${-radius}h${barWidth - 2 * radius}q${radius} 0 ${radius} ${radius}V${y(0)}z" fill="${series[s]!.color}"/>`
        return bar + line(center, y(high), center, y(Math.max(low, 0)), INK, 1.5)
      })
      const middle = groupLeft + (series.length * (barWidth + gap)) / 2
      return columns.join('') + text(middle, y(0) + 20, label, { anchor: 'middle', color: INK })
    })
    const grid = ticks.map((tick) =>
      line(panelLeft, y(tick), panelLeft + panelWidth - groupGap / 2, y(tick), GRID),
    )
    const heading = text(panelLeft + groupGap, top - 16, title, { color: INK, weight: 600 })
    return grid.join('') + bars.join('') + heading
  })
  const scale = ticks.map((tick) =>
    text(left - 8, y(tick) + 4, tick.toLocaleString('en-US'), { anchor: 'end' }),
  )
  return document(
    width,
    top + plotHeight + 36,
    legend(series, left, 24, 180) +
      text(width - 16, 24, axis, { anchor: 'end' }) +
      scale.join('') +
      drawn.join(''),
  )
}

/** One dot per measurement in labelled rows. The color tells the series, and missing values stay empty. */
export function dotRows({
  axis,
  series,
  rows,
}: {
  axis: string
  series: Series[]
  rows: { label: string; detail?: string; values: (number | undefined)[] }[]
}) {
  const [left, top, rowHeight, plotWidth] = [330, 48, 44, 440]
  const ticks = ticksFor(Math.max(...rows.flatMap(({ values }) => values.map((value) => value ?? 0))))
  const x = (value: number) => left + (plotWidth * value) / ticks.at(-1)!
  const bottom = top + rows.length * rowHeight
  const grid = ticks.map(
    (tick) =>
      line(x(tick), top, x(tick), bottom, GRID) +
      text(x(tick), bottom + 20, String(tick), { anchor: 'middle' }),
  )
  const drawn = rows.map(({ label, detail, values }, i) => {
    const y = top + (i + 0.5) * rowHeight
    // Shifted a little vertically, so equal values do not hide each other.
    const dots = values.map((value, s) =>
      value === undefined ? '' : dot(x(value), y + (s - (series.length - 1) / 2) * 8, series[s]!.color),
    )
    const heading = text(left - 16, detail ? y - 2 : y + 5, label, { anchor: 'end', color: INK })
    const note = detail ? text(left - 16, y + 15, detail, { anchor: 'end', size: 12 }) : ''
    return heading + note + dots.join('')
  })
  return document(
    left + plotWidth + 30,
    bottom + 52,
    legend(series, left, 24, 140) +
      text(left + plotWidth, bottom + 42, axis, { anchor: 'end' }) +
      grid.join('') +
      drawn.join(''),
  )
}

/** What came out for what went in, against the dashed line where the two are equal. */
export function achieved({
  axes,
  points,
  equal,
  color,
}: {
  axes: { x: string; y: string }
  points: { x: number; y: number }[]
  /** Label of the dashed line */
  equal: string
  color: string
}) {
  const [left, top, plotWidth, plotHeight] = [60, 40, 560, 260]
  const ticks = ticksFor(Math.max(...points.flatMap(({ x, y }) => [x, y])))
  const max = ticks.at(-1)!
  const x = (value: number) => left + (plotWidth * value) / max
  const y = (value: number) => top + plotHeight * (1 - value / max)
  const bottom = top + plotHeight
  const scales = ticks.map((tick) => {
    const label = tick.toLocaleString('en-US')
    return (
      line(left, y(tick), left + plotWidth, y(tick), GRID) +
      text(left - 8, y(tick) + 4, label, { anchor: 'end' }) +
      text(x(tick), bottom + 20, label, { anchor: 'middle' })
    )
  })
  const reference =
    line(x(0), y(0), x(max), y(max), MUTED, 1, '4 4') +
    text(x(max * 0.6) - 12, y(max * 0.6) - 8, equal, { anchor: 'end' })
  return document(
    left + plotWidth + 30,
    bottom + 48,
    text(left, 22, axes.y) +
      text(left + plotWidth, bottom + 42, axes.x, { anchor: 'end' }) +
      scales.join('') +
      reference +
      points.map((point) => dot(x(point.x), y(point.y), color)).join(''),
  )
}

const fontFile = (weight: string) =>
  Bun.fileURLToPath(import.meta.resolve(`@expo-google-fonts/sarabun/${weight}/Sarabun_${weight}.ttf`))
const FONT_FILES = [fontFile('400Regular'), fontFile('600SemiBold')]

/** Google Docs does not take SVG, so this saves a PNG sharp enough for print. */
export function saveChart(directory: string, name: string, svg: string) {
  const image = new Resvg(svg, {
    fitTo: { mode: 'zoom', value: 3 },
    font: { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: FONT },
  })
  return Bun.write(join(directory, `${name}.png`), image.render().asPng())
}
