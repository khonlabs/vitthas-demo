/** attribute ที่ adapter ทุกตัวต้องใส่ใน span ที่สร้าง ชื่ออื่นใช้ตาม OpenTelemetry semantic conventions */
export const FW = {
  /** รหัสเฟรมเวิร์ก เช่น `nestjs` */
  name: 'fw.name',
  /** ชั้นกลางที่ใช้ร่วมกันทุกเฟรมเวิร์ก ดู `LAYERS` */
  layer: 'fw.layer',
  /** ชื่อที่เฟรมเวิร์กใช้เรียกขั้นตอนนี้เอง เช่น `preHandler hook` */
  native: 'fw.native',
} as const

/** header ที่ SDK ใช้ส่ง API key ของโปรเจกต์ */
export const API_KEY_HEADER = 'x-vitthas-key'
