import { compiled, param, rawAs } from '@hypequery/clickhouse'

/* นิพจน์ที่ใช้ซ้ำใน select ชื่อคอลัมน์มาจากโค้ดเท่านั้น ห้ามต่อค่าจากผู้ใช้เข้ามา */

/** SQL ที่เขียนเองทั้งคำสั่ง ใช้เมื่อ query ซ้อนกันจน builder อ่านยากกว่า ค่าทุกตัวยังส่งแยกจาก SQL ผ่าน `param` */
export { compiled, param, rawAs }

/** จุดเวลาเป็น epoch ms ตามที่ API ใช้ */
export const epochMs = <Alias extends string>(column: string, alias: Alias) =>
  rawAs<number, Alias>(`toUnixTimestamp64Milli(${column})`, alias)

/** ค่าประมาณที่ใช้หน่วยความจำคงที่ ไม่ว่าจะมีกี่แถว */
export const quantile = <Alias extends string>(level: number, column: string, alias: Alias) =>
  rawAs<number, Alias>(`quantileTDigest(${level})(${column})`, alias)

export const count = <Alias extends string>(alias: Alias, condition?: string) =>
  rawAs<number, Alias>(condition ? `countIf(${condition})` : 'count()', alias)

/**
 * ค่าสำหรับเทียบกับคอลัมน์เวลา hypequery ส่ง Date เป็น DateTime64(3) ซึ่งเทียบได้กับทุกความละเอียด
 * แต่ type ของมันรับเฉพาะ string ซึ่ง ClickHouse แปลงไม่ได้เมื่อความละเอียดไม่ตรงกับคอลัมน์
 */
export const instant = (ms: number) => new Date(ms) as unknown as string
