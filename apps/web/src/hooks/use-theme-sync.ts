import { useEffect } from 'react'
import { useUi } from '~/stores/ui'

const darkQuery = '(prefers-color-scheme: dark)'

/** Loads the saved choice, then keeps data-theme on <html> in line with it and with the system theme. */
export function useThemeSync() {
  useEffect(() => {
    const system = window.matchMedia(darkQuery)
    const apply = () => {
      const { theme } = useUi.getState()
      document.documentElement.dataset.theme =
        theme === 'system' ? (system.matches ? 'dark' : 'light') : theme
    }
    // persist is missing when the browser blocks localStorage
    void useUi.persist?.rehydrate()
    apply()
    system.addEventListener('change', apply)
    const unsubscribe = useUi.subscribe(apply)
    return () => {
      system.removeEventListener('change', apply)
      unsubscribe()
    }
  }, [])
}

/** Sets the theme before the first paint, so the page doesn't flash. */
export const themeScript = `try{var t=JSON.parse(localStorage.getItem('vitthas-ui')).state.theme;document.documentElement.dataset.theme=t==='system'?(matchMedia('${darkQuery}').matches?'dark':'light'):t}catch{}`
