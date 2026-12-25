import { useEffect, useState } from 'react'

/** ค่าล่าสุดหลังหยุดเปลี่ยนไปครู่หนึ่ง ใช้กับช่องที่เปลี่ยนถี่แต่ไม่ต้องถามข้อมูลทุกครั้ง */
export function useDebounced<T>(value: T, delayMs = 150) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delayMs)
    return () => clearTimeout(timer)
  }, [value, delayMs])
  return settled
}
