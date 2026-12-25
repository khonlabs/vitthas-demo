import { useEffect } from 'react'
import { useUi } from '~/stores/ui'

const darkQuery = '(prefers-color-scheme: dark)'

/** อ่านค่าที่บันทึกไว้ แล้วให้ data-theme บน <html> ตรงกับธีมที่เลือกและธีมของเครื่อง */
export function useThemeSync() {
  useEffect(() => {
    const system = window.matchMedia(darkQuery)
    const apply = () => {
      const { theme } = useUi.getState()
      document.documentElement.dataset.theme =
        theme === 'system' ? (system.matches ? 'dark' : 'light') : theme
    }
    // persist จะไม่มีค่าเมื่อเบราว์เซอร์ปิด localStorage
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

/** ตั้งธีมก่อนวาดหน้าแรก กันหน้าจอกระพริบ */
export const themeScript = `try{var t=JSON.parse(localStorage.getItem('vitthas-ui')).state.theme;document.documentElement.dataset.theme=t==='system'?(matchMedia('${darkQuery}').matches?'dark':'light'):t}catch{}`
