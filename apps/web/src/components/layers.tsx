import { type Layer, LayerSchema, type LayerTimes } from '@vitthas/contracts'
import { cn } from 'cn'
import { m } from 'motion/react'
import { Tooltip, TooltipContent, TooltipTrigger } from '~/components/ui/tooltip'
import { ms, percent } from '~/lib/format'
import { LAYERS, presentLayers, totalOf } from '~/lib/layers'

export function LayerIcon({ layer, className }: { layer: Layer; className?: string }) {
  const { Icon } = LAYERS[layer]
  return <Icon aria-hidden className={cn('size-3.5 shrink-0', className)} />
}

/** The same fill as in the bars, to look up what a part of a bar is. */
export const LayerSwatch = ({ layer }: { layer: Layer }) => (
  <span
    aria-hidden
    className="inline-block size-3 shrink-0 rounded-[3px]"
    style={{ background: LAYERS[layer].fill }}
  />
)

export function LayerTag({ layer }: { layer: Layer }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[13px] whitespace-nowrap">
      <LayerSwatch layer={layer} />
      {layer}
    </span>
  )
}

export function LayerLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1">
      {LayerSchema.options.map((l) => (
        <li key={l} title={LAYERS[l].hint}>
          <LayerTag layer={l} />
        </li>
      ))}
    </ul>
  )
}

type LayerBarProps = {
  layers: LayerTimes
  /** The time that fills the whole width, for comparing several bars. */
  max?: number
  className?: string
}

/** Time split by layer. It looks the same on every page. Hover for the numbers. */
export function LayerBar({ layers, max, className }: LayerBarProps) {
  const total = totalOf(layers)
  const parts = presentLayers(layers)
  const summary = parts.map(({ layer, time }) => `${layer} ${ms(time)}`).join(', ')
  return (
    <Tooltip>
      <TooltipTrigger
        render={<div role="img" aria-label={`Time by layer: ${summary}`} className="w-full py-1.5" />}
      >
        <m.div
          initial={false}
          animate={{ width: `${max ? Math.max(2, (total / max) * 100) : 100}%` }}
          transition={{ duration: 0.45, ease: [0.25, 1, 0.5, 1] }}
          className={cn('flex h-2 gap-0.5 overflow-hidden rounded-[3px]', className)}
        >
          {parts.map(({ layer, time }) => (
            <span
              key={layer}
              className="min-w-px transition-[flex-grow] duration-500 ease-out-quart"
              style={{ background: LAYERS[layer].fill, flex: `${time} 0 0` }}
            />
          ))}
        </m.div>
      </TooltipTrigger>
      <TooltipContent className="block w-52 p-2.5">
        {parts.map(({ layer, time }) => (
          <div key={layer} className="flex items-center justify-between gap-3 py-0.5">
            <LayerTag layer={layer} />
            <span className="tabular-nums">
              <span className="font-medium">{ms(time)}</span>{' '}
              <span className="inline-block w-9 text-right text-muted-foreground">
                {percent(time / total)}
              </span>
            </span>
          </div>
        ))}
      </TooltipContent>
    </Tooltip>
  )
}
