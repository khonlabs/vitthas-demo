import { useState, type PointerEvent } from 'react'
import { LayerSchema, type Framework, type Layer, type LayerTimes } from '~/schemas'
import { ms, percent } from '~/lib/format'

export const LAYERS: Record<Layer, { label: string; color: string; hint: string }> = {
  request: { label: 'request', color: 'var(--l-request)', hint: 'เวลาของเฟรมเวิร์กเองนอกเหนือจากชั้นอื่น' },
  middleware: { label: 'middleware', color: 'var(--l-middleware)', hint: 'middleware, interceptor หรือ onRequest hook' },
  guard: { label: 'guard', color: 'var(--l-guard)', hint: 'ตรวจสิทธิ์ก่อนเข้า handler' },
  pipe: { label: 'pipe', color: 'var(--l-pipe)', hint: 'ตรวจและแปลงข้อมูลขาเข้า' },
  handler: { label: 'handler', color: 'var(--l-handler)', hint: 'controller, route handler หรือ processor' },
  provider: { label: 'provider', color: 'var(--l-provider)', hint: 'โค้ดธุรกิจใน service หรือ repository' },
  db: { label: 'db', color: 'var(--l-db)', hint: 'คำสั่งไปยังฐานข้อมูล' },
  external: { label: 'external', color: 'var(--l-external)', hint: 'เรียกบริการอื่นผ่านเครือข่าย' },
}

export const FRAMEWORK_LABEL: Record<Framework, string> = { express: 'Express', fastify: 'Fastify', nestjs: 'NestJS' }

export function LayerDot({ layer }: { layer: Layer }) {
  return <span aria-hidden className="inline-block size-2.5 shrink-0 rounded-[3px]" style={{ background: LAYERS[layer].color }} />
}

export function LayerTag({ layer }: { layer: Layer }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-xs">
      <LayerDot layer={layer} />
      {LAYERS[layer].label}
    </span>
  )
}

export function LayerLegend({ layers = LayerSchema.options }: { layers?: Layer[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1">
      {layers.map((l) => (
        <li key={l} title={LAYERS[l].hint}>
          <LayerTag layer={l} />
        </li>
      ))}
    </ul>
  )
}

/** แถบแบ่งเวลาตามชั้น ใช้หน้าตาเดียวกันทุกหน้า ความกว้างรวมเทียบกับ max ได้ */
export function LayerStrip({ layers, max, tall }: { layers: LayerTimes; max?: number; tall?: boolean }) {
  const [tip, setTip] = useState<{ left: number; top: number } | null>(null)
  const total = Object.values(layers).reduce((a, b) => a + b, 0)
  const parts = LayerSchema.options.filter((l) => layers[l] > 0)
  const summary = parts.map((l) => `${l} ${ms(layers[l])} (${percent(layers[l] / total)})`).join(', ')
  const show = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const height = parts.length * 20 + 24
    const below = r.bottom + 8 + height < window.innerHeight
    setTip({ left: Math.max(8, Math.min(e.clientX - 100, window.innerWidth - 216)), top: below ? r.bottom + 8 : r.top - 8 - height })
  }
  return (
    <div
      className="relative z-10 w-full py-1"
      onPointerEnter={show}
      onPointerLeave={() => setTip(null)}
      // แถบนี้อยู่เหนือลิงก์ของแถว จึงส่งคลิกต่อไปให้ลิงก์
      onClick={(e) => e.currentTarget.closest('tr')?.querySelector<HTMLAnchorElement>('a.row-link')?.click()}
    >
      <div
        role="img"
        aria-label={`เวลาเฉลี่ยแยกตามชั้น: ${summary}`}
        className={`flex gap-[2px] ${tall ? 'h-5' : 'h-2'}`}
        style={{ width: max ? `${Math.max(2, (total / max) * 100)}%` : '100%' }}
      >
        {parts.map((l) => (
          <span key={l} className={tall ? 'rounded-[4px]' : 'rounded-[2px]'} style={{ background: LAYERS[l].color, flex: `${layers[l]} 0 0` }} />
        ))}
      </div>
      {tip && (
        // fixed เพื่อไม่ให้ถูกตัดโดยตารางที่เลื่อนแนวนอนได้
        <div className="border-line bg-surface pointer-events-none fixed z-50 w-52 rounded-md border p-2.5 shadow-lg" style={tip}>
          {parts.map((l) => (
            <div key={l} className="flex h-5 items-center justify-between gap-3 text-xs">
              <LayerTag layer={l} />
              <span className="font-medium tabular-nums">{ms(layers[l])}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
