import { createFileRoute, Outlet } from '@tanstack/react-router'
import { FocusLayout } from '~/features/onboarding/focus-layout'

/** หน้าที่ทำทีละเรื่องโดยไม่มีเมนู: ติดตั้งครั้งแรก เข้าสู่ระบบ สร้างโปรเจกต์ */
export const Route = createFileRoute('/_focus')({
  component: () => (
    <FocusLayout>
      <Outlet />
    </FocusLayout>
  ),
})
