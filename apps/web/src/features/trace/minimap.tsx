import type { Span } from '@vitthas/contracts'
import { type PointerEvent, useRef, useState } from 'react'
import { LAYERS } from '~/lib/layers'
import type { Domain } from '~/lib/scale'
import { clampWindow, isZoomed } from './time-window'

const HEIGHT = 44

type MinimapProps = {
  spans: Span[]
  total: number
  plain: boolean
  view: Domain
  onChange: (view: Domain) => void
}

/** A small picture of the whole request. Drag to zoom into a part, or drag the zoomed frame to move it. */
export function Minimap({ spans, total, plain, view, onChange }: MinimapProps) {
  const [draft, setDraft] = useState<Domain | null>(null)
  const drag = useRef<{ at: number; pan: Domain | null } | null>(null)
  const zoomed = isZoomed(view, total)
  const [from, to] = draft ?? view

  const timeAt = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    return Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * total
  }
  return (
    <div
      aria-hidden
      className="relative cursor-crosshair touch-none overflow-hidden rounded-lg bg-muted"
      style={{ height: HEIGHT + 8 }}
      onPointerDown={(e) => {
        const at = timeAt(e)
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { at, pan: zoomed && at >= view[0] && at <= view[1] ? view : null }
      }}
      onPointerMove={(e) => {
        if (!drag.current) return
        const at = timeAt(e)
        const { at: origin, pan } = drag.current
        if (pan) onChange(clampWindow([pan[0] + at - origin, pan[1] + at - origin], total))
        else setDraft([Math.min(origin, at), Math.max(origin, at)])
      }}
      onPointerUp={() => {
        if (draft && draft[1] - draft[0] > total * 0.005) onChange(clampWindow(draft, total))
        drag.current = null
        setDraft(null)
      }}
      onPointerCancel={() => {
        drag.current = null
        setDraft(null)
      }}
      onDoubleClick={() => onChange([0, total])}
    >
      <Bars spans={spans} total={total} plain={plain} />
      {(zoomed || draft) && (
        <>
          <Shade style={{ left: 0, width: `${(from / total) * 100}%` }} />
          <Shade style={{ right: 0, width: `${(1 - to / total) * 100}%` }} />
          <span
            className="absolute inset-y-0 cursor-grab rounded-sm ring-2 ring-primary ring-inset"
            style={{ left: `${(from / total) * 100}%`, width: `${((to - from) / total) * 100}%` }}
          />
        </>
      )}
    </div>
  )
}

/** Apart from the frame, so dragging it doesn't draw every bar again. */
function Bars({ spans, total, plain }: Pick<MinimapProps, 'spans' | 'total' | 'plain'>) {
  const step = HEIGHT / spans.length
  return spans.map((s, i) => (
    <span
      key={s.id}
      className="absolute min-w-0.5 rounded-[1px]"
      style={{
        top: 4 + i * step,
        height: Math.max(1, step - 0.75),
        left: `${(s.start / total) * 100}%`,
        width: `${(s.duration / total) * 100}%`,
        background: plain ? 'var(--bar)' : LAYERS[s.layer].color,
      }}
    />
  ))
}

const Shade = ({ style }: { style: React.CSSProperties }) => (
  <span className="absolute inset-y-0 bg-background/75" style={style} />
)
