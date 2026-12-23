import { useLayoutEffect, useRef, useState } from 'react'

/** ความกว้างจริงของ element เพื่อวาดกราฟที่ขนาดจริง ไม่ยืดตัวอักษร */
export function useWidth<T extends HTMLElement>(initial = 640) {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(initial)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setWidth(el.clientWidth)
    const observer = new ResizeObserver(() => setWidth(el.clientWidth))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, width] as const
}
