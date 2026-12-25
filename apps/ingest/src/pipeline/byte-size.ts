/**
 * หน่วยความจำที่ข้อมูลใช้โดยประมาณ เป็น byte
 *
 * span หนึ่งตัวใหญ่ต่างกันได้เป็นพันเท่าตาม attribute และ stack trace นับจำนวน span อย่างเดียวจึงคุมหน่วยความจำไม่ได้
 */
export function approximateBytes(value: unknown): number {
  if (typeof value === 'string') return 32 + value.length
  if (typeof value !== 'object' || value === null) return 8
  let bytes = 64
  for (const item of Object.values(value)) bytes += 8 + approximateBytes(item)
  return bytes
}
