import type { Layer, LayerTimes } from '@vitthas/contracts'
import { cn } from 'cn'
import { LayerDot } from '~/components/layers'
import { ms, percent } from '~/lib/format'
import { LAYERS, presentLayers, totalOf } from '~/lib/layers'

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
    <section aria-label="เวลาแยกตามชั้น" className="mb-8">
      <h2 className="text-[17px] leading-snug font-semibold">เวลาหมดไปกับชั้นไหน</h2>
      <p className="mb-3 text-[13px] text-muted-foreground">
        {active ? 'กดที่ชั้นเพื่อเน้นเฉพาะขั้นตอนของชั้นนั้น' : 'ข้อมูลนี้มาจาก adapter ของเฟรมเวิร์ก'}
      </p>
      <div aria-hidden className={cn('flex h-7 overflow-hidden rounded-lg', active && 'gap-0.5')}>
        {parts.map(({ layer: l, time }) => (
          <button
            key={l}
            type="button"
            tabIndex={-1}
            disabled={!active}
            title={active ? LAYERS[l].hint : undefined}
            onClick={() => onFocus(focus === l ? null : l)}
            className={cn(
              'min-w-0.5 transition-[opacity,background-color] duration-300',
              focus && focus !== l && 'opacity-25',
            )}
            style={{ background: active ? LAYERS[l].color : 'var(--bar)', flex: `${time} 0 0` }}
          />
        ))}
      </div>
      <div className="mt-2 grid *:[grid-area:1/1]">
        {!active && <p className="self-center text-[13px]">ไม่มีข้อมูลชั้น รู้เพียงเวลารวม {ms(total)}</p>}
        {/* ซ่อนแต่ยังกินที่ เนื้อหาข้างล่างจึงไม่ขยับเมื่อสลับมุมมอง */}
        <ul className={cn('-ml-2 flex flex-wrap gap-x-1', !active && 'invisible')}>
          {parts.map(({ layer: l, time }) => (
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
                <span className="font-medium tabular-nums">{ms(time)}</span>
                <span className="text-muted-foreground tabular-nums">{percent(time / total)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
