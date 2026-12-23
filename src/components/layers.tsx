import { cn } from 'cn'
import { m } from 'motion/react'
import { Tooltip, TooltipContent, TooltipTrigger } from '~/components/ui/tooltip'
import { ms, percent } from '~/lib/format'
import { LAYERS, presentLayers, totalOf } from '~/lib/layers'
import { type Layer, LayerSchema, type LayerTimes } from '~/schemas'

export function LayerDot({ layer, className }: { layer: Layer; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('inline-block size-2.5 shrink-0 rounded-[3px]', className)}
      style={{ background: LAYERS[layer].color }}
    />
  )
}

export function LayerTag({ layer }: { layer: Layer }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[13px] whitespace-nowrap">
      <LayerDot layer={layer} />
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
  /** เวลาที่ถือว่าเต็มความกว้าง ใช้เมื่อต้องเทียบหลายแถบ */
  max?: number
  className?: string
}

/** แถบแบ่งเวลาตามชั้น หน้าตาเดียวกันทุกหน้า ชี้เพื่อดูตัวเลข */
export function LayerBar({ layers, max, className }: LayerBarProps) {
  const total = totalOf(layers)
  const parts = presentLayers(layers)
  const summary = parts.map((l) => `${l} ${ms(layers[l])}`).join(', ')
  return (
    <Tooltip>
      <TooltipTrigger
        render={<div role="img" aria-label={`เวลาแยกตามชั้น: ${summary}`} className="w-full py-1.5" />}
      >
        <m.div
          initial={false}
          animate={{ width: `${max ? Math.max(2, (total / max) * 100) : 100}%` }}
          transition={{ duration: 0.45, ease: [0.25, 1, 0.5, 1] }}
          className={cn('flex h-2 gap-0.5 overflow-hidden rounded-[3px]', className)}
        >
          {parts.map((l) => (
            <span
              key={l}
              className="min-w-px transition-[flex-grow] duration-500 ease-out-quart"
              style={{ background: LAYERS[l].color, flex: `${layers[l]} 0 0` }}
            />
          ))}
        </m.div>
      </TooltipTrigger>
      <TooltipContent className="block w-52 p-2.5">
        {parts.map((l) => (
          <div key={l} className="flex items-center justify-between gap-3 py-0.5">
            <LayerTag layer={l} />
            <span className="tabular-nums">
              <span className="font-medium">{ms(layers[l])}</span>{' '}
              <span className="inline-block w-9 text-right text-muted-foreground">
                {percent(layers[l] / total)}
              </span>
            </span>
          </div>
        ))}
      </TooltipContent>
    </Tooltip>
  )
}
