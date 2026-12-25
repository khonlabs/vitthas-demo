/** ชั้นกลางเรียงตามลำดับที่คำขอเดินผ่าน หน้าจอรู้จักแค่ชุดนี้ จึงเพิ่มเฟรมเวิร์กได้โดยไม่ต้องแก้ UI */
export const LAYERS = [
  /** เวลาของเฟรมเวิร์กเองในคำขอ HTTP */
  'request',
  /** งานเบื้องหลังหนึ่งชิ้น เช่นข้อความจากคิวหรือ cron */
  'job',
  'middleware',
  'guard',
  'pipe',
  'handler',
  'provider',
  'db',
  'external',
] as const

export type Layer = (typeof LAYERS)[number]

const KNOWN: ReadonlySet<string> = new Set(LAYERS)

export const isLayer = (value: string | undefined): value is Layer => value !== undefined && KNOWN.has(value)
