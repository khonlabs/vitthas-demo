import { RouteName, ToneBadge } from '~/components/badges'
import { percent, times } from '~/lib/format'
import { VERDICT } from '~/lib/verdict'
import type { DeployDetail, RouteCompare } from '~/schemas'

/** route ที่เปลี่ยนไปจริง เรียงจากที่ต้องดูก่อน */
export const changedRoutes = ({ routes }: DeployDetail) =>
  routes
    .filter((r) => r.verdict !== 'same' && r.verdict !== 'unsure')
    .sort((a, b) => VERDICT[a.verdict].order - VERDICT[b.verdict].order || b.after.p95 - a.after.p95)

export function changeText({ verdict, before, after }: RouteCompare) {
  if (verdict === 'errors') return `ล้มเหลว ${percent(after.errorRate)}`
  if (verdict === 'slower') return `ช้าลง ${times(after.p95 / before.p95)}`
  if (verdict === 'faster') return `เร็วขึ้น ${times(before.p95 / after.p95)}`
  return VERDICT[verdict].label
}

/** ผลของ deploy แบบย่อ */
export function Impact({ detail }: { detail: DeployDetail }) {
  const changed = changedRoutes(detail)
  const { newErrors } = detail
  if (!changed.length && !newErrors.length) return <ToneBadge tone="neutral">ไม่พบผลกระทบ</ToneBadge>
  return (
    <ul className="space-y-1.5">
      {changed.map((r) => (
        <li key={r.routeId} className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <ToneBadge tone={VERDICT[r.verdict].tone}>{changeText(r)}</ToneBadge>
          <RouteName method={r.method} path={r.path} />
        </li>
      ))}
      {newErrors.map((e) => (
        <li key={e.fingerprint} className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <ToneBadge tone="critical">ข้อผิดพลาดใหม่</ToneBadge>
          <span className="font-medium break-all">{e.type}</span>
        </li>
      ))}
    </ul>
  )
}
