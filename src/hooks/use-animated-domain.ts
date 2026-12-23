import { animate, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import type { Domain } from '~/components/charts/scale'

/** ซูมแกนเวลาจากช่วงเดิมไปช่วงใหม่ จุดเดิมจึงเลื่อนไปที่ของมันแทนที่จะกระโดด */
export function useAnimatedDomain(from: number, to: number): Domain {
  const [domain, setDomain] = useState<Domain>([from, to])
  const shown = useRef(domain)
  const still = useReducedMotion()
  useEffect(() => {
    const [a, b] = shown.current
    if (a === from && b === to) return
    const controls = animate(0, 1, {
      duration: still ? 0 : 0.55,
      ease: [0.25, 1, 0.5, 1],
      onUpdate: (k) => {
        shown.current = [a + (from - a) * k, b + (to - b) * k]
        setDomain(shown.current)
      },
    })
    return () => controls.stop()
  }, [from, to, still])
  return domain
}
