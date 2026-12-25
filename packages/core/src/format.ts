/* หน้าเว็บและชื่อปัญหาที่ worker เขียนใช้รูปแบบตัวเลขเดียวกัน */

export function ms(n: number) {
  if (n === 0) return '0 ms'
  if (n < 0.1) return `${Math.max(1, Math.round(n * 1000))} µs`
  if (n >= 1000) return `${(n / 1000).toFixed(2)} s`
  return n >= 10 ? `${Math.round(n)} ms` : `${n.toFixed(1)} ms`
}

export const percent = (ratio: number) => `${(ratio * 100).toFixed(ratio > 0 && ratio < 0.1 ? 1 : 0)}%`
