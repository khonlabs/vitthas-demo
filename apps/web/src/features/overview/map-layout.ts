import { Graph, layout } from '@dagrejs/dagre'
import type { ServiceMap } from '@vitthas/contracts'

type Point = { x: number; y: number }
type Size = { width: number; height: number }

/** The top left corner of a card. */
export type PlacedService = Point & Size & { id: string }
export type PlacedCall = { from: string; to: string; path: string }
export type MapLayout = Size & { services: PlacedService[]; calls: PlacedCall[] }

const GAP = { between: 20, across: 72 }

/** Places callers left of the services they call. A call that skips a column gets its own lane, so it never hides behind a card. */
export function layoutMap(services: (Size & { id: string })[], calls: ServiceMap['calls']): MapLayout {
  const graph = new Graph()
  graph.setGraph({ rankdir: 'LR', nodesep: GAP.between, ranksep: GAP.across })
  graph.setDefaultEdgeLabel(() => ({}))
  for (const { id, width, height } of services) graph.setNode(id, { width, height })
  const known = calls.filter(({ from, to }) => graph.hasNode(from) && graph.hasNode(to))
  for (const { from, to } of known) graph.setEdge(from, to)
  layout(graph)

  const { width = 0, height = 0 } = graph.graph()
  const columnWidth = Math.max(...services.map((service) => service.width))
  return {
    width,
    height,
    // dagre gives the center of each node
    services: services.map((service) => {
      const { x, y } = graph.node(service.id)
      return { ...service, x: x - service.width / 2, y: y - service.height / 2 }
    }),
    calls: known.map(({ from, to }) => ({
      from,
      to,
      path: pathOf(graph.node(from), graph.node(to), lanesOf(graph.edge(from, to).points), columnWidth),
    })),
  }
}

/** dagre puts one point between every two columns, and one in every column that the line only passes. Those are the lanes. */
const lanesOf = (points: Point[]) => points.slice(1, -1).filter((_, index) => index % 2 === 1)

/** Curves between columns and runs straight through them. A call back to an earlier column leaves from the left side. */
function pathOf(source: Point & Size, target: Point & Size, lanes: Point[], columnWidth: number) {
  const side = target.x >= source.x ? 1 : -1
  const before = ({ x, y }: Point, width: number) => ({ x: x - (side * width) / 2, y })
  const after = ({ x, y }: Point, width: number) => ({ x: x + (side * width) / 2, y })
  const starts = [after(source, source.width), ...lanes.map((lane) => after(lane, columnWidth))]
  const ends = [...lanes.map((lane) => before(lane, columnWidth)), before(target, target.width)]
  return starts
    .map((from, index) => {
      const to = ends[index]!
      const middle = (from.x + to.x) / 2
      return `${index ? 'L' : 'M'}${from.x},${from.y}C${middle},${from.y} ${middle},${to.y} ${to.x},${to.y}`
    })
    .join('')
}
