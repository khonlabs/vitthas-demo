import { Graph, layout } from '@dagrejs/dagre'
import type { ServiceMap } from '@vitthas/contracts'

type Point = { x: number; y: number }
type Size = { width: number; height: number }

/** The top left corner of a card. */
export type PlacedService = Point & Size & { id: string }
export type PlacedCall = { from: string; to: string; path: string }
export type MapLayout = Size & { services: PlacedService[]; calls: PlacedCall[] }

const GAP = { between: 20, across: 72 }
/** The part of the gap between two columns where lines may turn. The rest is for the arrow. */
const TURNS = 40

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
  const callers = [...new Set(known.map(({ from }) => from))]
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
      path: pathOf(
        [
          graph.node(from),
          ...lanesOf(graph.edge(from, to).points).map((lane) => ({ ...lane, width: columnWidth })),
          graph.node(to),
        ],
        ((callers.indexOf(from) + 0.5) / callers.length - 0.5) * TURNS,
      ),
    })),
  }
}

/** dagre puts one point between every two columns, and one in every column that the line only passes. Those are the lanes. */
const lanesOf = (points: Point[]) => points.slice(1, -1).filter((_, index) => index % 2 === 1)

/**
 * Runs straight through columns and turns between them. Every caller turns at its own place, so the lines of two
 * callers never lie on top of each other. A call back to an earlier column leaves from the left side.
 */
function pathOf(stops: (Point & { width: number })[], shift: number) {
  const [source, target] = [stops[0]!, stops.at(-1)!]
  const side = target.x >= source.x ? 1 : -1
  const enter = ({ x, width }: Point & { width: number }) => x - (side * width) / 2
  const leave = ({ x, width }: Point & { width: number }) => x + (side * width) / 2
  const turns = stops
    .slice(1)
    .map((stop, index) => `H${(leave(stops[index]!) + enter(stop)) / 2 + shift}V${stop.y}`)
  return `M${leave(source)},${source.y}${turns.join('')}H${enter(target)}`
}
