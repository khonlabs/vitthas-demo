import { cn } from 'cn'
import { m } from 'motion/react'
import { LayerDot } from '~/components/layers'
import { ms, percent } from '~/lib/format'
import { LAYERS, presentLayers, totalOf } from '~/lib/layers'
import type { Layer, LayerTimes } from '~/schemas'

type LayerBreakdownProps = {
  layers: LayerTimes
  /** ไม่มีข้อมูลชั้นเมื่อดูแบบไม่มี adapter */
  active: boolean
  focus: Layer | null
  onFocus: (layer: Layer | null) => void
}

/** เวลาของคำขอแยกตามชั้น กดชั้นเพื่อเน้นขั้นตอนของชั้นนั้นในลำดับการทำงาน */
export function LayerBreakdown({ layers, active, focus, onFocus }: LayerBreakdownProps) {
  const total = totalOf(layers)
  const parts = presentLayers(layers)
  return (
    <m.section
      aria-label="เวลาแยกตามชั้น"
      aria-hidden={!active}
      inert={!active}
      initial={false}
      animate={
        active ? { height: 'auto', opacity: 1, marginBottom: 32 } : { height: 0, opacity: 0, marginBottom: 0 }
      }
      transition={{ duration: 0.4, ease: [0.25, 1, 0.5, 1] }}
      className="overflow-hidden"
    >
      <h2 className="text-[17px] leading-snug font-semibold">เวลาหมดไปกับชั้นไหน</h2>
      <p className="mb-3 text-[13px] text-muted-foreground">กดที่ชั้นเพื่อเน้นเฉพาะขั้นตอนของชั้นนั้น</p>
      <div aria-hidden className="flex h-7 gap-0.5 overflow-hidden rounded-lg">
        {parts.map((l) => (
          <button
            key={l}
            type="button"
            tabIndex={-1}
            title={LAYERS[l].hint}
            onClick={() => onFocus(focus === l ? null : l)}
            className={cn('min-w-0.5 transition-opacity duration-200', focus && focus !== l && 'opacity-25')}
            style={{ background: LAYERS[l].color, flex: `${layers[l]} 0 0` }}
          />
        ))}
      </div>
      <ul className="mt-2 -ml-2 flex flex-wrap gap-x-1">
        {parts.map((l) => (
          <li key={l}>
            <button
              type="button"
              aria-pressed={focus === l}
              title={LAYERS[l].hint}
              onClick={() => onFocus(focus === l ? null : l)}
              className="flex h-9 items-center gap-1.5 rounded-md px-2 text-[13px] outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-accent"
            >
              <LayerDot layer={l} />
              <span className="font-mono">{l}</span>
              <span className="font-medium tabular-nums">{ms(layers[l])}</span>
              <span className="text-muted-foreground tabular-nums">{percent(layers[l] / total)}</span>
            </button>
          </li>
        ))}
      </ul>
    </m.section>
  )
}
