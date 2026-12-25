import { createFileRoute } from '@tanstack/react-router'
import { app } from '~/server'

/** Passes every request under /api to Elysia, so the web app and the API share one process and origin. */
export const Route = createFileRoute('/api/$')({
  server: { handlers: { ANY: ({ request }) => app.fetch(request) } },
})
