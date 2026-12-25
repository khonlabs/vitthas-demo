import type { ClickHouseQuery } from './client'
import { rawAs } from './expressions'

type FirstOccurrence = { environment: string; service_version: string }
type LatestOccurrence = {
  trace_id: string
  environment: string
  service_version: string
  service: string
  route_id: string
  method: string
  route: string
  layer: string
  native: string
  span_name: string
  type: string
  message: string
}

/** กลุ่มข้อผิดพลาดพร้อมรายละเอียดของครั้งแรกและครั้งล่าสุด ผู้เรียกกรองเพิ่มและสั่ง `execute` เอง */
export const selectErrorGroups = (query: ClickHouseQuery) =>
  query
    .table('error_groups')
    .select([
      'project_id',
      'fingerprint',
      // แถวของกลุ่มเดียวกันที่ ClickHouse ยังไม่ได้รวม ต้องรวมเองตอนอ่าน
      rawAs<number, 'first_seen'>('toUnixTimestamp64Milli(min(first).time)', 'first_seen'),
      rawAs<number, 'last_seen'>('toUnixTimestamp64Milli(max(latest).time)', 'last_seen'),
      rawAs<FirstOccurrence, 'first_occurrence'>('min(first)', 'first_occurrence'),
      rawAs<LatestOccurrence, 'latest_occurrence'>('max(latest)', 'latest_occurrence'),
    ])
    .groupBy(['project_id', 'fingerprint'])
