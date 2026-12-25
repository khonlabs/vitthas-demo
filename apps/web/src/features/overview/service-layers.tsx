import { ServiceTag } from '~/components/badges'
import { LayerBar, LayerLegend } from '~/components/layers'
import { Section } from '~/components/page'
import { int, ms, percent } from '~/lib/format'
import { totalOf } from '~/lib/layers'
import type { LayerTimes, ServiceId, Stats } from '~/schemas'

type ServiceSummary = Stats & { service: ServiceId; version: string; layers: LayerTimes }

export function ServiceLayers({ services }: { services: ServiceSummary[] }) {
  const max = Math.max(...services.map((s) => totalOf(s.layers)))
  return (
    <Section title="เวลาหมดไปกับชั้นไหน" note="เวลาเฉลี่ยต่อคำขอ ใช้ชั้นชุดเดียวกันจึงเทียบกันได้แม้คนละเฟรมเวิร์ก">
      <ul className="divide-y border-y">
        {services.map((s) => (
          <li
            key={s.service}
            className="grid items-center gap-x-6 gap-y-1 py-3 sm:grid-cols-[13rem_minmax(0,1fr)]"
          >
            <div>
              <p className="font-medium">
                <ServiceTag service={s.service} />
              </p>
              <p className="text-[13px] text-muted-foreground tabular-nums">
                {int(s.count)} คำขอ ล้มเหลว {percent(s.errorRate)}
              </p>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_4rem] items-center gap-3">
              <LayerBar layers={s.layers} max={max} className="h-4 rounded-md" />
              <span className="text-right font-medium tabular-nums">{ms(totalOf(s.layers))}</span>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-3">
        <LayerLegend />
      </div>
    </Section>
  )
}
