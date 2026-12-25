import { createRequire, syncBuiltinESMExports } from 'node:module'
import { join } from 'node:path'
import { registerInstrumentations } from '@opentelemetry/instrumentation'
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http'
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg'
import { UndiciInstrumentation } from '@opentelemetry/instrumentation-undici'
import { traceBunClients } from './bun-clients'
import { traceDrivers } from './drivers'

/** A `pg` that is already loaded may be a dependency of another package in the monorepo, which the app cannot resolve from its own folder */
const LOADED_PG = /[\\/]node_modules[\\/](?:pg[\\/]lib|pg-pool)[\\/]index\.js$/

/**
 * Instrumentation patches a module when it is `require`d, but the app calls the SDK after importing everything,
 * so ask for the same module from the cache again. Users then need neither `--require` nor a different import order.
 */
function reloadPatched() {
  const app = createRequire(process.argv[1] ?? join(process.cwd(), 'index.js'))
  const reload = (id: string) => {
    try {
      app(id)
    } catch {
      // The app does not use this library
    }
  }
  for (const id of ['http', 'https', 'pg', 'pg-pool']) reload(id)
  for (const path of Object.keys(app.cache)) if (LOADED_PG.test(path)) reload(path)
  // `import { request } from 'node:http'` keeps pointing at the original function until told to update
  syncBuiltinESMExports()
}

/** Outgoing requests and database queries outside any request, such as at startup, are not work anyone asked for */
export function instrumentLibraries() {
  registerInstrumentations({
    instrumentations: [
      new HttpInstrumentation({ requireParentforOutgoingSpans: true }),
      new UndiciInstrumentation({ requireParentforSpans: true }),
      new PgInstrumentation({ requireParentSpan: true }),
    ],
  })
  reloadPatched()
  traceDrivers()
  traceBunClients()
}
