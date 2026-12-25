/**
 * Adds simulated data on a developer machine. Run `bun run dev` and create the first account in the web app first.
 * The data goes into the first organization, because projects are visible only to members of their organization.
 *
 * Projects are created directly in the database, but telemetry comes in through OTLP like a real app.
 *
 *   bun run seed                 every system, the last 24 hours
 *   bun run seed talad-shop      only one system
 *   bun run seed --live          keep sending after that
 */
import { parseArgs } from 'node:util'
import { connectPostgres, recreateSampleProject } from '@vitthas/postgres'
import { readEnv } from '@vitthas/runtime'
import { SCENARIOS, simulate } from '@vitthas/simulator'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    live: { type: 'boolean', default: false },
    endpoint: { type: 'string', default: 'http://localhost:4318' },
  },
})
const scenarios = SCENARIOS.filter((s) => positionals.length === 0 || positionals.includes(s.id))
const postgres = connectPostgres(readEnv().DATABASE_URL)
const organization = await postgres.query.organization.findFirst({ orderBy: { createdAt: 'asc' } })
if (!organization) {
  console.error(
    'There is no organization yet. Open http://localhost:3000, create the first account, then run this again.',
  )
  process.exit(1)
}

await Promise.all(
  scenarios.map(async (scenario) => {
    const { apiKey } = await recreateSampleProject(postgres, {
      organizationId: organization.id,
      name: scenario.name,
      sample: 'ready',
    })
    console.log(`Sending data of ${scenario.name}`)
    await simulate({ scenario, apiKey: apiKey.secret, endpoint: values.endpoint, live: values.live })
    console.log(`Sent all past data of ${scenario.name}`)
  }),
)
await postgres.close()
