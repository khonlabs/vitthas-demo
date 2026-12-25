import { FW, isLayer, type Layer } from '@vitthas/semantics'
import type { SpanKind } from './span'

/**
 * ชั้นของ span ใช้ `fw.layer` จาก adapter ก่อน ถ้าไม่มีให้เดาจาก OpenTelemetry semantic conventions
 * แอปที่ติดตั้งแค่ OpenTelemetry ธรรมดาจึงยังเห็นเวลาฐานข้อมูลและบริการภายนอกแยกออกมา
 */
export function inferLayer(kind: SpanKind, attributes: Record<string, string>): Layer {
  const declared = attributes[FW.layer]
  if (isLayer(declared)) return declared
  if (kind === 'server') return 'request'
  if (kind === 'consumer') return 'job'
  if (attributes['db.system.name'] ?? attributes['db.system']) return 'db'
  if (kind === 'client' || kind === 'producer') return 'external'
  return 'provider'
}
