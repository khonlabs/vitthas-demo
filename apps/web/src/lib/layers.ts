import { type Layer, LayerSchema, type LayerTimes } from '@vitthas/contracts'
import {
  Box,
  Braces,
  Clock,
  CloudUpload,
  Database,
  Funnel,
  Globe,
  Layers,
  type LucideIcon,
  ShieldCheck,
} from 'lucide-react'

/** The app's own work has a hue. The layers around it are gray, and stripes or dots tell those apart. */
const stripes = (color: string, angle: number) =>
  `repeating-linear-gradient(${angle}deg, ${color} 0 3px, ${faint(color)} 3px 6px)`
const dots = (color: string) =>
  `conic-gradient(from 270deg at 2px 2px, ${color} 90deg, ${faint(color)} 0) 0 0 / 4px 4px`
const faint = (color: string) => `color-mix(in oklab, ${color} 62%, var(--background))`

type LayerLook = {
  /** For marks too small to show a pattern. */
  color: string
  /** A CSS background. */
  fill: string
  Icon: LucideIcon
  hint: string
}

export const LAYERS: Record<Layer, LayerLook> = {
  request: {
    color: 'var(--l-request)',
    fill: 'var(--l-request)',
    Icon: Globe,
    hint: "The framework's own time, outside the other layers",
  },
  job: {
    color: 'var(--l-job)',
    fill: stripes('var(--l-job)', 135),
    Icon: Clock,
    hint: "The job runner's own time, outside the other layers",
  },
  middleware: {
    color: 'var(--l-middleware)',
    fill: 'var(--l-middleware)',
    Icon: Layers,
    hint: 'Middleware, interceptors and onRequest hooks',
  },
  guard: {
    color: 'var(--l-guard)',
    fill: stripes('var(--l-guard)', 45),
    Icon: ShieldCheck,
    hint: 'Permission checks before the handler',
  },
  pipe: {
    color: 'var(--l-pipe)',
    fill: dots('var(--l-pipe)'),
    Icon: Funnel,
    hint: 'Validates and converts the input',
  },
  handler: {
    color: 'var(--l-handler)',
    fill: 'var(--l-handler)',
    Icon: Braces,
    hint: 'Controllers, route handlers and processors',
  },
  provider: {
    color: 'var(--l-provider)',
    fill: 'var(--l-provider)',
    Icon: Box,
    hint: 'Business code in services and repositories',
  },
  db: { color: 'var(--l-db)', fill: 'var(--l-db)', Icon: Database, hint: 'Database queries' },
  external: {
    color: 'var(--l-external)',
    fill: stripes('var(--l-external)', 45),
    Icon: CloudUpload,
    hint: 'Calls to other services over the network',
  },
}

export const totalOf = (layers: LayerTimes) => Object.values(layers).reduce((a, b) => a + b, 0)

/** The layers that took time, in the order a request passes through them. */
export const presentLayers = (layers: LayerTimes) =>
  LayerSchema.options.flatMap((layer) => {
    const time = layers[layer] ?? 0
    return time > 0 ? { layer, time } : []
  })
