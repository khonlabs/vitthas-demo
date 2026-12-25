import type { KnownFramework, Layer } from '@vitthas/semantics'
import type { Rng } from './random'

export type Frame = { fn: string; file: string; line: number }
export type Failure = { type: string; message: string; stack: Frame[] }
export type ErrorDef = { type: string; message: (r: Rng) => string; stack: Frame[] }

/** ต้นไม้ของขั้นตอนก่อนแปลงเป็น span เวลาเริ่มคำนวณจากลำดับของลูก */
export type Node = {
  service: string
  framework: KnownFramework
  name: string
  layer: Layer
  native: string
  self: number
  children: Node[]
  error?: Failure
  attributes?: Record<string, string | number>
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
  service: string
  /** ทุกบริการที่คำขอผ่าน */
  via: string[]
  weight: number
  build: (ctx: BuildContext) => { root: Node; status: number }
}

export type DeployDef = {
  id: string
  service: string
  version: string
  previousVersion: string
  ts: number
  commit: string
  message: string
  author: string
  filesChanged: string[]
}

/** ระบบจำลองหนึ่งระบบที่ซ่อนปัญหาไว้ให้ค้นหา */
export type Scenario = {
  id: string
  name: string
  description: string
  seed: number
  /** จำนวนคำขอใน 24 ชั่วโมง */
  requests: number
  services: Record<string, { framework: KnownFramework; version: string; kind: 'http' | 'worker' }>
  deploys: DeployDef[]
  routes: RouteDef[]
}

/** เฟรมของแอปและของ library แยกกันด้วย path ใน stack trace */
export const app = (fn: string, file: string, line: number): Frame => ({ fn, file, line })
export const lib = app

export const HOUR = 3_600_000
/** เหตุการณ์ในสถานการณ์เขียนเทียบกับเวลานี้ แล้วเลื่อนมาเป็นเวลาจริงตอนส่ง */
export const SCENARIO_NOW = Date.parse('2026-12-24T10:30:00+07:00')
export const at = (iso: string) => Date.parse(`${iso}+07:00`)
