import type { Layer, LayerTimes } from '@vitthas/contracts'
import { cn } from 'cn'
import { LayerIcon, LayerSwatch } from '~/components/layers'
import { ms, percent } from '~/lib/format'
import { LAYERS, presentLayers, totalOf } from '~/lib/layers'

type LayerBreakdownProps = {
  layers: LayerTimes
  /** There is no layer data in the view without an adapter. */
  active: boolean
  focus: Layer | null
  onFocus: (layer: Layer | null) => void
}

/** The request's time by layer. Click a layer to highlight its steps in the timeline. */
export function LayerBreakdown({ layers, active, focus, onFocus }: LayerBreakdownProps) {
  const total = totalOf(layers)
  const parts = presentLayers(layers)
  return (
    <section aria-label="Time by layer" className="mb-8">
      <h2 className="text-[17px] leading-snug font-bold">Where the time goes</h2>
      <p className="mb-3 text-[13px] text-muted-foreground">
        {active ? 'Click a layer to highlight its steps.' : 'This comes from the framework adapter.'}
      </p>
      <div aria-hidden className={cn('flex h-7 overflow-hidden rounded-lg', active && 'gap-0.5')}>
        {parts.map(({ layer: l, time }) => (
          // The legend below has the same buttons with names, so this bar is hidden from screen readers
          // eslint-disable-next-line jsx-a11y/control-has-associated-label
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
            style={{ background: active ? LAYERS[l].fill : 'var(--bar)', flex: `${time} 0 0` }}
          />
        ))}
      </div>
      <div className="mt-2 grid *:[grid-area:1/1]">
        {!active && <p className="self-center text-[13px]">No layer data, only the total of {ms(total)}</p>}
        {/* Hidden but still takes up space, so the content below stays put when the view changes */}
        <ul className={cn('-ml-3 flex flex-wrap gap-x-1', !active && 'invisible')}>
          {parts.map(({ layer: l, time }) => (
            <li key={l}>
              <button
                type="button"
                aria-pressed={focus === l}
                title={LAYERS[l].hint}
                onClick={() => onFocus(focus === l ? null : l)}
                className="flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-accent"
              >
                <LayerSwatch layer={l} />
                <LayerIcon layer={l} />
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
