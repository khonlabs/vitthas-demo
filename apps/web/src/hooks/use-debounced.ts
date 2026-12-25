import { useEffect, useState } from 'react'

/** The latest value once it stops changing for a moment. For fields that change often but don't need a request each time. */
export function useDebounced<T>(value: T, delayMs = 150) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delayMs)
    return () => clearTimeout(timer)
  }, [value, delayMs])
  return settled
}
