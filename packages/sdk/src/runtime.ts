import type { Layer } from '@vitthas/semantics'

/** ชั้นของฟังก์ชันที่ทำงานก่อน handler */
export type RequestLayer = Extract<Layer, 'middleware' | 'guard' | 'pipe'>

export type Runtime = {
  framework: string
  /** false เมื่อแอปตั้ง OpenTelemetry ไว้เองแล้ว SDK จึงคุมได้แค่ span ที่ตัวเองสร้าง */
  ownsProvider: boolean
  layers: Record<string, RequestLayer>
  flush(): Promise<void>
}

/** แอปหนึ่งอาจโหลด SDK ทั้งแบบ ESM และ CommonJS สองสำเนานี้ต้องเห็นสถานะเดียวกัน */
const KEY = Symbol.for('vitthas.runtime')
const shared = globalThis as { [KEY]?: Runtime }

export const getRuntime = () => shared[KEY]

export const setRuntime = (runtime: Runtime | undefined) => {
  shared[KEY] = runtime
}
