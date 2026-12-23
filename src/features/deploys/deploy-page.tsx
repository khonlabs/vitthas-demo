import { useSuspenseQuery } from '@tanstack/react-query'
import { Link, useParams } from '@tanstack/react-router'
import { FileCode2 } from 'lucide-react'
import { RouteName, ServiceTag } from '~/components/badges'
import { LayerBar, LayerLegend } from '~/components/layers'
import { BackLink, PageHeader, Section } from '~/components/page'
import { dateTime, int, minutes, ms, percent, signedMs, times } from '~/lib/format'
import { totalOf } from '~/lib/layers'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import { VERDICT } from '~/lib/verdict'
import type { DeployDetail, RouteCompare } from '~/schemas'
import { CompareChart } from './compare-chart'
import { changedRoutes } from './impact'

export function DeployPage() {
  const { project } = useScope()
  const { deployId } = useParams({ from: '/deploys/$deployId' })
  const { data } = useSuspenseQuery(queries.deploy(project, deployId))
  const { deploy: d, routes, newErrors, windowMinutes } = data
  const retimed = changedRoutes(data).filter((r) => r.verdict !== 'errors')
  return (
    <>
      <PageHeader
        back={<BackLink to="/deploys">Deploy</BackLink>}
        title={headline(data)}
        note={
          <>
            <ServiceTag service={d.service} /> {d.version} แทน {d.previousVersion} เมื่อ {dateTime(d.ts)} น. โดย{' '}
            {d.author}
          </>
        }
      />
      <div className="mb-10 rounded-xl bg-muted px-4 py-3">
        <p className="font-medium break-words">
          {d.message}{' '}
          <span className="font-mono text-[13px] font-normal text-muted-foreground">{d.commit}</span>
        </p>
        <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-0.5 font-mono text-[13px] text-muted-foreground">
          {d.filesChanged.map((f) => (
            <li key={f} className="flex min-w-0 items-center gap-1.5">
              <FileCode2 className="size-3.5 shrink-0" aria-hidden />
              <span className="break-all">{f}</span>
            </li>
          ))}
        </ul>
      </div>
      <Section
        title="p95 ก่อนและหลัง"
        note={`${minutes(windowMinutes)} ก่อนและหลัง deploy ของทุก route ที่ผ่าน ${d.service} วงโปร่งคือก่อน วงทึบคือหลัง`}
      >
        <CompareChart
          routes={routes.toSorted(
            (a, b) => VERDICT[a.verdict].order - VERDICT[b.verdict].order || b.after.p95 - a.after.p95,
          )}
        />
      </Section>
      {retimed.length > 0 && (
        <Section className="mt-12" title="เวลาที่เปลี่ยนอยู่ในชั้นไหน" note="เวลาเฉลี่ยต่อคำขอ">
          <ul className="grid gap-4 lg:grid-cols-2">
            {retimed.map((r) => (
              <LayerChange key={r.routeId} route={r} />
            ))}
          </ul>
          <div className="mt-4">
            <LayerLegend />
          </div>
        </Section>
      )}
      {newErrors.length > 0 && (
        <Section className="mt-12" title="ข้อผิดพลาดที่ไม่เคยพบก่อน deploy นี้">
          <ul className="divide-y border-y">
            {newErrors.map((e) => (
              <li
                key={e.fingerprint}
                className="relative flex items-center gap-4 px-2 py-3 hover:bg-muted/60"
              >
                <div className="min-w-0 flex-1">
                  <Link
                    to="/errors/$fingerprint"
                    params={{ fingerprint: e.fingerprint }}
                    className="row-link font-semibold break-all"
                  >
                    {e.type}
                  </Link>
                  <p className="font-mono text-[13px] break-words text-muted-foreground">{e.message}</p>
                </div>
                <span className="shrink-0 font-medium tabular-nums">{int(e.count)} ครั้ง</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  )
}

function headline(detail: DeployDetail) {
  const [first, ...rest] = changedRoutes(detail)
  if (!first) return detail.newErrors.length ? 'มีข้อผิดพลาดใหม่หลัง deploy นี้' : 'ไม่พบผลกระทบจาก deploy นี้'
  const { method, path, verdict, before, after } = first
  const what = {
    errors: `ล้มเหลวจาก ${percent(before.errorRate)} เป็น ${percent(after.errorRate)}`,
    slower: `ช้าลง ${times(after.p95 / before.p95)}`,
    faster: `เร็วขึ้น ${times(before.p95 / after.p95)}`,
    same: '',
    unsure: '',
  }[verdict]
  return `${method} ${path} ${what}${rest.length ? ` และอีก ${rest.length} route เปลี่ยนไป` : ''}`
}

function LayerChange({ route: r }: { route: RouteCompare }) {
  const max = Math.max(totalOf(r.before.layers), totalOf(r.after.layers))
  return (
    <li className="rounded-xl border p-4">
      <RouteName method={r.method} path={r.path} />
      <p className="mt-1 text-[15px]">
        ชั้น <strong className="font-semibold">{r.topLayer}</strong> {signedMs(r.topLayerDelta)}
      </p>
      <dl className="mt-2">
        {(['before', 'after'] as const).map((side) => (
          <div key={side} className="grid grid-cols-[2.25rem_minmax(0,1fr)_4rem] items-center gap-2">
            <dt className="text-[13px] text-muted-foreground">{side === 'before' ? 'ก่อน' : 'หลัง'}</dt>
            <dd>
              <LayerBar layers={r[side].layers} max={max} className="h-4 rounded-md" />
            </dd>
            <dd className="text-right font-medium tabular-nums">{ms(totalOf(r[side].layers))}</dd>
          </div>
        ))}
      </dl>
    </li>
  )
}
