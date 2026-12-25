import { HARMLESS, type Incident, type Service } from './incidents'
import type { Deployed, OpenShop } from './shop'
import { runTraffic } from './traffic'

const MINUTE = 60_000

/** Minutes from the first customer until each event. */
export type Schedule = { firstDeploy: number; incident: number; lastDeploy: number; end: number }

/**
 * The deploys around the incident tempt the system to blame them. The earlier one has more quiet time before it than
 * after it, as in any system watched for a while, and the later one follows closely.
 */
export const SCHEDULE: Schedule = { firstDeploy: 7, incident: 12, lastDeploy: 14, end: 24 }

export type Played = {
  startedAt: number
  /** null means nothing went wrong and every deploy was fine. */
  incidentAt: number | null
  endedAt: number
  deploys: Deployed[]
}

/** The service that shows the symptoms. External faults hit orders. */
const homeOf = (incident: Incident | null): Service =>
  incident && 'change' in incident ? incident.change.service : 'orders'

/** Customers use the shop all the time while deploys follow the schedule and the incident starts. */
export async function play(
  shop: OpenShop,
  incident: Incident | null,
  { perSecond, schedule = SCHEDULE }: { perSecond: number; schedule?: Schedule },
): Promise<Played> {
  const home = homeOf(incident)
  const neighbour: Service = home === 'orders' ? 'catalog' : 'orders'
  const customers = new AbortController()
  const startedAt = Date.now()
  const traffic = runTraffic(shop, perSecond, customers.signal)
  const until = (minute: number) => Bun.sleep(startedAt + minute * MINUTE - Date.now())

  await until(schedule.firstDeploy)
  const deploys = [await shop.deploy(HARMLESS[home][0])]
  await until(schedule.incident)
  const incidentAt = incident && Date.now()
  if (!incident) deploys.push(await shop.deploy(HARMLESS[home][1]))
  else if ('change' in incident) deploys.push(await shop.deploy(incident.change))
  else shop.setProviderFault(incident.providerFault)
  await until(schedule.lastDeploy)
  deploys.push(await shop.deploy(HARMLESS[neighbour][0]))
  await until(schedule.end)
  customers.abort()
  await traffic
  return { startedAt, incidentAt, endedAt: Date.now(), deploys }
}
