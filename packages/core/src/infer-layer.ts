import { FW, isLayer, type Layer } from '@vitthas/semantics'
import type { SpanKind } from './span'

type Attributes = Record<string, string>
type Instrumentation = { attribute: string; framework: string; layers: Record<string, Layer> }

/**
 * instrumentation มาตรฐานของ OpenTelemetry บอกชนิดของขั้นตอนด้วย attribute ของตัวเอง
 * แยกได้หยาบกว่า adapter แต่ทำให้แอปที่เพิ่งต่อเข้ามาเห็น middleware และ handler ทันที
 */
const INSTRUMENTATIONS: Instrumentation[] = [
  {
    attribute: 'express.type',
    framework: 'express',
    layers: { middleware: 'middleware', router: 'middleware', request_handler: 'handler' },
  },
  // Express 5 ใช้ package `router` แยกออกมา
  {
    attribute: 'router.type',
    framework: 'express',
    layers: { middleware: 'middleware', request_handler: 'handler' },
  },
  {
    attribute: 'fastify.type',
    framework: 'fastify',
    layers: { hook: 'middleware', 'request-handler': 'handler' },
  },
  {
    attribute: 'nestjs.type',
    framework: 'nestjs',
    layers: { request_context: 'handler', handler: 'handler' },
  },
  { attribute: 'koa.type', framework: 'koa', layers: { middleware: 'middleware', router: 'handler' } },
]

const instrumentationOf = (attributes: Attributes) =>
  INSTRUMENTATIONS.find(({ attribute }) => attributes[attribute] !== undefined)

/**
 * ชั้นของ span ใช้ `fw.layer` จาก adapter ก่อน ถ้าไม่มีให้เดาจาก OpenTelemetry semantic conventions
 * แอปที่ติดตั้งแค่ OpenTelemetry ธรรมดาจึงยังเห็นเวลาฐานข้อมูลและบริการภายนอกแยกออกมา
 */
export function inferLayer(kind: SpanKind, attributes: Attributes): Layer {
  const declared = attributes[FW.layer]
  if (isLayer(declared)) return declared
  if (kind === 'server') return 'request'
  if (kind === 'consumer') return 'job'
  if (attributes['db.system.name']) return 'db'
  if (kind === 'client' || kind === 'producer') return 'external'
  const step = instrumentationOf(attributes)
  return step?.layers[attributes[step.attribute]!] ?? 'provider'
}

/** เฟรมเวิร์กที่ adapter หรือ instrumentation บอกไว้ใน span ค่าว่างคือไม่รู้ */
export const inferFramework = (attributes: Attributes) =>
  attributes[FW.name] || instrumentationOf(attributes)?.framework || ''
