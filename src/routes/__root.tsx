import type { QueryClient } from '@tanstack/react-query'
import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from '@tanstack/react-router'
import { useEffect, type ReactNode } from 'react'
import { Shell } from '~/components/shell'
import { Empty, TextLink } from '~/components/common'
import { useUi } from '~/stores/ui'
import css from '~/styles.css?url'

// อ่านธีมที่บันทึกไว้ก่อนวาดหน้าแรก กันหน้าจอกระพริบ
const themeScript = `try{document.documentElement.dataset.theme=JSON.parse(localStorage.getItem('vitthas-ui')).state.theme}catch{}`

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Vitthas' },
      { name: 'description', content: 'ระบบสังเกตการณ์แบ็กเอนด์ที่เข้าใจโครงสร้างของ Express, Fastify และ NestJS' },
    ],
    links: [{ rel: 'stylesheet', href: css }],
    scripts: [{ children: themeScript }],
  }),
  shellComponent: Document,
  component: App,
  notFoundComponent: () => (
    <Empty title="ไม่พบสิ่งที่คุณเปิด">ลิงก์อาจพิมพ์ผิดหรือข้อมูลถูกลบไปแล้ว <TextLink to="/">กลับไปหน้าภาพรวม</TextLink></Empty>
  ),
  errorComponent: ({ reset }) => (
    <Empty title="แสดงหน้านี้ไม่ได้">
      <button type="button" className="underline" onClick={reset}>ลองอีกครั้ง</button>
    </Empty>
  ),
})

function App() {
  useEffect(() => {
    const apply = () => { document.documentElement.dataset.theme = useUi.getState().theme }
    // persist จะไม่มีค่าเมื่อเบราว์เซอร์ปิด localStorage
    void useUi.persist?.rehydrate()
    apply()
    return useUi.subscribe(apply)
  }, [])
  return <Shell><Outlet /></Shell>
}

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="th" suppressHydrationWarning>
      <head><HeadContent /></head>
      <body>{children}<Scripts /></body>
    </html>
  )
}
