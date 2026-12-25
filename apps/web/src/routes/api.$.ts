import { createFileRoute } from '@tanstack/react-router'
import { app } from '~/server'

/** ส่งทุกคำขอใต้ /api ให้ Elysia เว็บและ API จึงอยู่ใน process และ origin เดียวกัน */
export const Route = createFileRoute('/api/$')({
  server: { handlers: { ANY: ({ request }) => app.fetch(request) } },
})
