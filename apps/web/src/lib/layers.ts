import { type Layer, LayerSchema, type LayerTimes } from '~/schemas'

export const LAYERS: Record<Layer, { color: string; hint: string }> = {
  request: { color: 'var(--l-request)', hint: 'เวลาของเฟรมเวิร์กเองนอกเหนือจากชั้นอื่น' },
  middleware: { color: 'var(--l-middleware)', hint: 'middleware, interceptor หรือ onRequest hook' },
  guard: { color: 'var(--l-guard)', hint: 'ตรวจสิทธิ์ก่อนเข้า handler' },
  pipe: { color: 'var(--l-pipe)', hint: 'ตรวจและแปลงข้อมูลขาเข้า' },
  handler: { color: 'var(--l-handler)', hint: 'controller, route handler หรือ processor' },
  provider: { color: 'var(--l-provider)', hint: 'โค้ดธุรกิจใน service หรือ repository' },
  db: { color: 'var(--l-db)', hint: 'คำสั่งไปยังฐานข้อมูล' },
  external: { color: 'var(--l-external)', hint: 'เรียกบริการอื่นผ่านเครือข่าย' },
}

export const totalOf = (layers: LayerTimes) => Object.values(layers).reduce((a, b) => a + b, 0)
/** ชั้นที่มีเวลาจริง เรียงตามลำดับที่คำขอเดินผ่าน */
export const presentLayers = (layers: LayerTimes) => LayerSchema.options.filter((l) => layers[l] > 0)
