import { join } from 'node:path'
import { createLogger, onShutdown, parseEnv } from '@vitthas/runtime'
import { serve } from 'srvx'
import { staticMiddleware } from 'srvx/static'
import { z } from 'zod'

/* Production entry point. During development Vite runs the server instead. */

const ONE_YEAR_SECONDS = 31_536_000

const log = createLogger('web')
const { PORT } = parseEnv(z.object({ PORT: z.coerce.number().int().default(3000) }))

/** Bun's default is 10 seconds. Testing an AI connection before saving can take longer. */
const IDLE_TIMEOUT_SECONDS = 60

/** Output of `vite build`, next to this file after the build */
const { default: app } = await import(join(import.meta.dir, 'server/server.js'))

const server = serve({
  port: PORT,
  silent: true,
  gracefulShutdown: false,
  bun: { idleTimeout: IDLE_TIMEOUT_SECONDS },
  middleware: [
    // File names contain a hash of the content, so the browser can keep them forever
    staticMiddleware({ dir: join(import.meta.dir, 'client'), maxAge: ONE_YEAR_SECONDS, immutable: true }),
  ],
  fetch: app.fetch,
})
await server.ready()
log.info('Ready', { port: PORT })

onShutdown(log, () => server.close())
