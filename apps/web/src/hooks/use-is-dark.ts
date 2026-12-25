import { useSyncExternalStore } from 'react'

const subscribe = (notify: () => void) => {
  const observer = new MutationObserver(notify)
  observer.observe(document.documentElement, { attributeFilter: ['data-theme'] })
  return () => observer.disconnect()
}

/** canvas ใช้ CSS variable ตรง ๆ ไม่ได้ จึงต้องวาดใหม่เมื่อธีมเปลี่ยน */
export const useIsDark = () =>
  useSyncExternalStore(
    subscribe,
    () => document.documentElement.dataset.theme === 'dark',
    () => false,
  )
