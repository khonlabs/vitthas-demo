import { type RefObject, useSyncExternalStore } from 'react'

/** Shorter lists are rendered whole, so the browser's own search finds every row. */
const WHOLE = 200
/** Rows come and go in blocks, so most scrolling renders nothing. */
const BLOCK = 25

function subscribe(notify: () => void) {
  window.addEventListener('scroll', notify, { passive: true })
  window.addEventListener('resize', notify)
  return () => {
    window.removeEventListener('scroll', notify)
    window.removeEventListener('resize', notify)
  }
}

/**
 * Which rows to render in a list that scrolls with the page, when every row has the same height.
 * TanStack Virtual does this too, but React Compiler skips every component that uses it.
 */
export function useVisibleRows(list: RefObject<HTMLElement | null>, count: number) {
  const blockAt = (y: number) => {
    const row = list.current?.firstElementChild
    if (!list.current || !row) return 0
    const { top } = list.current.getBoundingClientRect()
    return Math.floor((y - top) / (row.getBoundingClientRect().height * BLOCK))
  }
  const first = useSyncExternalStore(
    subscribe,
    () => blockAt(0),
    () => 0,
  )
  const last = useSyncExternalStore(
    subscribe,
    () => blockAt(window.innerHeight),
    () => 1,
  )
  // One more block on each side, so fast scrolling shows no gap
  if (count > WHOLE) return { from: (first - 1) * BLOCK, to: (last + 2) * BLOCK }
  return { from: 0, to: count }
}
