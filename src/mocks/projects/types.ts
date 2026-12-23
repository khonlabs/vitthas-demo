import type { AlertInput, Deploy, Framework, Layer, ServiceId, SpanError, StackFrame } from '~/schemas'
import type { Rng } from '../random'

/** ต้นไม้ของขั้นตอนก่อนแปลงเป็น span เวลาเริ่มคำนวณจากลำดับของลูก */
export type Node = {
  service: ServiceId
  framework: Framework
  name: string
  layer: Layer
  native: string
  self: number
  children: Node[]
  error?: SpanError
  attributes?: Record<string, string | number>
}

export type ServiceDef = {
  framework: Framework
  /** รุ่นก่อน deploy แรกในข้อมูล */
  version: string
  /** worker ไม่รับ HTTP และใช้เวลานานตามปกติ */
  kind: 'http' | 'worker'
}

export type BuildContext = {
  /** ชื่อ span แรกของ route นี้ */
  label: string
  r: Rng
  ts: number
  /** เกิดหลัง deploy นี้หรือไม่ */
  after: (deployId: string) => boolean
}

export type RouteDef = {
  id: string
  method: string
  path: string
  service: ServiceId
  /** ทุกบริการที่คำขอผ่าน */
  via: ServiceId[]
  weight: number
  build: (ctx: BuildContext) => { root: Node; status: number }
}

export type ErrorDef = { type: string; message: (r: Rng) => string; stack: StackFrame[] }

export type ProjectDef = {
  id: string
  name: string
  description: string
  seed: number
  requests: number
  services: Record<ServiceId, ServiceDef>
  deploys: Deploy[]
  routes: RouteDef[]
  alerts: (AlertInput & { id: string; enabled: boolean })[]
}

export const app = (fn: string, file: string, line: number): StackFrame => ({ fn, file, line, inApp: true })
export const lib = (fn: string, file: string, line: number): StackFrame => ({ fn, file, line, inApp: false })

export const bangkok = (iso: string) => Date.parse(`${iso}+07:00`)
