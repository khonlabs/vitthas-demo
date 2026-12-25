import type { DeployDetail } from '@vitthas/contracts'
import { RouteName, ToneBadge } from '~/components/badges'
import { byImpact, ChangeBadge } from '~/components/route-change'

/** Routes that really changed, the most urgent first. */
export const changedRoutes = ({ routes }: DeployDetail) =>
  routes.filter((r) => r.verdict !== 'same' && r.verdict !== 'unsure').sort(byImpact)

/** Too few requests doesn't mean all is well. */
export const isInconclusive = ({ routes }: DeployDetail) => routes.every((r) => r.verdict === 'unsure')

/** What a deploy did, in short. */
export function Impact({ detail }: { detail: DeployDetail }) {
  const changed = changedRoutes(detail)
  const { newErrors } = detail
  if (!changed.length && !newErrors.length)
    return (
      <ToneBadge tone="neutral">{isInconclusive(detail) ? 'Too few requests' : 'No impact found'}</ToneBadge>
    )
  return (
    <ul className="space-y-1.5">
      {changed.map((r) => (
        <li key={r.routeId} className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <ChangeBadge route={r} />
          <RouteName method={r.method} path={r.path} />
        </li>
      ))}
      {newErrors.map((e) => (
        <li key={e.fingerprint} className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <ToneBadge tone="critical">New error</ToneBadge>
          <span className="font-medium break-all">{e.type}</span>
        </li>
      ))}
    </ul>
  )
}
