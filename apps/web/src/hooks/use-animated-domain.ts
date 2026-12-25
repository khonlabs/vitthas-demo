import { useEffect, useRef, useState } from 'react'
import type { Domain } from '~/lib/scale'
import { tween } from '~/lib/tween'
import { useReducedMotion } from './use-reduced-motion'

/** Animates the time axis to its new range, so a dot slides to its place and doesn't jump. */
export function useAnimatedDomain(from: number, to: number): Domain {
  const [domain, setDomain] = useState<Domain>([from, to])
  const shown = useRef(domain)
  const still = useReducedMotion()
  useEffect(() => {
    const [a, b] = shown.current
    if (a === from && b === to) return
    const show = (k: number) => {
      shown.current = [a + (from - a) * k, b + (to - b) * k]
      setDomain(shown.current)
    }
    if (still) return show(1)
    return tween(550, show)
  }, [from, to, still])
  return domain
}
