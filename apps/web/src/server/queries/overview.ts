import { type ClickHouse, count, instant, quantile, rawAs } from '@vitthas/clickhouse'
import type { LayerTimes, Overview, ScopeQuery } from '@vitthas/contracts'
import { selectRequests, statsOf, toStats } from './requests'
import { previousWindow, type Window, windowOf } from './window'

const mapValues = (times: Record<string, number>, change: (value: number) => number): LayerTimes =>
  Object.fromEntries(Object.entries(times).map(([layer, value]) => [layer, change(value)]))

/** แต่ละบริการนับทุกครั้งที่ถูกเรียก และใช้เฉพาะเวลาของตัวเอง ไม่รวมบริการที่เรียกต่อ */
async function servicesIn(
  { query }: ClickHouse,
  projectId: string,
  service: string | undefined,
  { from, to }: Window,
): Promise<Overview['services']> {
  let rows = query
    .table('requests')
    .where('project_id', 'eq', projectId)
    .where('start_time', 'gte', instant(from))
    .where('start_time', 'lt', instant(to))
  if (service) rows = rows.where('service', 'eq', service)
  const found = await rows
    .select([
      'service',
      rawAs<string, 'latest_framework'>('argMax(framework, start_time)', 'latest_framework'),
      rawAs<string, 'latest_version'>('argMax(service_version, start_time)', 'latest_version'),
      rawAs<Record<string, number>, 'layer_times'>('sumMap(service_layers)', 'layer_times'),
      count('total'),
      count('failures', 'failed'),
      quantile(0.5, 'duration_ms', 'p50'),
      quantile(0.95, 'duration_ms', 'p95'),
    ])
    .groupBy('service')
    .orderBy('service')
    .execute()
  return found.map((row) => ({
    ...toStats(row),
    service: row.service,
    framework: row.latest_framework,
    version: row.latest_version,
    layers: mapValues(row.layer_times, (sum) => sum / row.total),
  }))
}

export async function overviewOf(
  clickhouse: ClickHouse,
  projectId: string,
  { range, service }: ScopeQuery,
): Promise<Overview> {
  const now = windowOf(range)
  const [current, before, services] = await Promise.all([
    selectRequests(clickhouse, projectId, { service }, now).then(statsOf),
    selectRequests(clickhouse, projectId, { service }, previousWindow(now)).then(statsOf),
    servicesIn(clickhouse, projectId, service, now),
  ])
  return { stats: current, previous: before.count > 0 ? before : null, services }
}
