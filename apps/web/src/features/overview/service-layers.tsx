import type { LayerTimes, Stats } from '@vitthas/contracts'
import { ServiceTag } from '~/components/badges'
import { LayerBar, LayerLegend } from '~/components/layers'
import { Section } from '~/components/page'
import { count, ms, percent } from '~/lib/format'
import { totalOf } from '~/lib/layers'

type ServiceSummary = Stats & { service: string; version: string; layers: LayerTimes }

export function ServiceLayers({ services }: { services: ServiceSummary[] }) {
  const max = Math.max(...services.map((s) => totalOf(s.layers)))
  return (
    <Section
      title="Where the time goes"
      note="Average time per request. All services share one set of layers, so they compare even across frameworks."
    >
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
                {count(s.count, 'request')}, {percent(s.errorRate)} failed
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
