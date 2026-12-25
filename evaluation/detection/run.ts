/**
 * Measures whether problems in real apps are found, whether the right deploy is blamed, and how long it takes.
 * Every shop is a real Elysia, NestJS and PostgreSQL app that sends traces to the real ingest and worker.
 *
 * There are three rounds, each keeping a different share of normal traces. A round takes 26 minutes, because the shops
 * run in real time. The rounds don't overlap: with 27 shops on one machine, the incidents slow down every other shop.
 *
 *   bun run infra
 *   bun run eval:detection
 *   bun run eval:detection --record     also records the incidents for the study with people
 */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { schema } from '@vitthas/postgres'
import { API_KEY_HEADER } from '@vitthas/semantics'
import { createTestDatabases, createTestProject, startIngest } from '@vitthas/testing'
import { eq } from 'drizzle-orm'
import { startShopDatabase } from '../incidents/database'
import { type Incident, INCIDENTS } from '../incidents/incidents'
import { play } from '../incidents/play'
import { installShop, openShop } from '../incidents/shop'
import { saveResults } from '../lib/results'
import { STUDY_INCIDENTS } from '../root-cause/plan'
import { startRecorder } from '../root-cause/recording'
import { type Reported, type Run, scoreRun, type Storage } from './score'

/** A small shop with steady use, about 14,000 requests per hour. */
const REQUESTS_PER_SECOND = 4
/** The last traces have to complete and be written, and the worker has to check once more. */
const SETTLE_MS = 90_000
const MINUTE = 60_000

/** One round each. Users can keep fewer normal traces in the settings, and detection must not change. */
const KEPT_PERCENTS = [100, 25, 5]

const { values } = parseArgs({ options: { record: { type: 'boolean', default: false } } })

const db = await createTestDatabases()
const ingest = await startIngest(db.env)
const worker = Bun.spawn(['bun', join(import.meta.dir, '../../apps/worker/src/main.ts')], {
  env: { ...process.env, ...db.env, INGEST_URL: ingest.endpoint },
  stdout: 'ignore',
})
const recorder = startRecorder(ingest.endpoint)
const work = await mkdtemp(join(tmpdir(), 'vitthas-detection-'))
await installShop(work)
const database = await startShopDatabase(join(import.meta.dir, '../shop/database.sql'))

async function reportedIn(projectId: string): Promise<Reported[]> {
  const { issue, deployment } = schema
  const rows = await db.postgres
    .select({ issue, deployment })
    .from(issue)
    .leftJoin(deployment, eq(deployment.id, issue.suspectDeploymentId))
    .where(eq(issue.projectId, projectId))
  return rows.map(({ issue: { kind, title, service, createdAt }, deployment: suspect }) => ({
    kind,
    title,
    service,
    blames: suspect && { service: suspect.service, version: suspect.version },
    reportedAt: createdAt.getTime(),
  }))
}

async function prepare(incident: Incident | null, keptPercent: number) {
  const name = `${incident?.id ?? 'no-incident'}-${keptPercent}`
  const { project, apiKey } = await createTestProject(db.postgres, name)
  const { samplingPolicy } = schema
  await db.postgres
    .update(samplingPolicy)
    .set({ baselinePercent: keptPercent })
    .where(eq(samplingPolicy.projectId, project.id))
  const recorded = values.record && keptPercent === 100 && STUDY_INCIDENTS.includes(incident?.id ?? '')
  const telemetry = {
    OTEL_EXPORTER_OTLP_ENDPOINT: recorded ? recorder.endpointOf(name) : ingest.endpoint,
    OTEL_EXPORTER_OTLP_HEADERS: `${API_KEY_HEADER}=${apiKey.secret}`,
  }
  const shop = await openShop({ work, name, database, telemetry })
  return { name, incident, keptPercent, recorded, projectId: project.id, shop }
}

type OpenedShop = Awaited<ReturnType<typeof prepare>>

async function measure({ name, incident, keptPercent, recorded, projectId, shop }: OpenedShop): Promise<Run> {
  const played = await play(shop, incident, { perSecond: REQUESTS_PER_SECOND })
  await Bun.sleep(SETTLE_MS)
  if (recorded && incident) await recorder.save(name, { incident: incident.id, played, logs: shop.logs })
  const { startedAt, incidentAt, endedAt, deploys } = played
  const culprit =
    incident && 'change' in incident ? deploys.find(({ patch }) => patch === incident.change.patch) : null
  return {
    incident: incident?.id ?? null,
    keptPercent,
    expected: incident?.expected ?? [],
    incidentAt,
    culprit: culprit ? { service: culprit.service, version: culprit.version } : null,
    deploys: deploys.length,
    minutes: (endedAt - startedAt) / MINUTE,
    reported: await reportedIn(projectId),
  }
}

/** Every incident and a shop without one, at the same time. */
async function playRound(keptPercent: number) {
  const shops: OpenedShop[] = []
  try {
    for (const incident of [...INCIDENTS, null]) shops.push(await prepare(incident, keptPercent))
    console.log(`Opened ${shops.length} shops that keep ${keptPercent}% of normal traces`)
    return await Promise.all(shops.map(measure))
  } finally {
    await Promise.all(shops.map(({ shop }) => shop.close()))
  }
}

function print(run: Run) {
  const { found, wrong, otherErrors } = scoreRun(run)
  const waits = found.map(({ expected, reported, blameRight }) =>
    reported
      ? `${expected.kind} ${((reported.reportedAt - run.incidentAt!) / MINUTE).toFixed(1)} min${blameRight ? '' : ' with the wrong blame'}`
      : `${expected.kind} ${expected.route} not found`,
  )
  console.log(`${run.incident ?? 'no incident'}, keeping ${run.keptPercent}%: ${waits.join(', ')}`)
  for (const { kind, title, blames } of wrong)
    console.log(`  wrong: ${kind} ${title} (${blames?.service ?? ''} ${blames?.version ?? ''})`)
  for (const { title } of otherErrors) console.log(`  other real error: ${title}`)
}

/** Rows and compressed size on disk, to estimate the space users need. */
async function storage(): Promise<Storage[]> {
  const { client } = db.clickhouse
  const read = async <T>(query: string) => (await client.query({ query, format: 'JSONEachRow' })).json<T>()
  const tables = await read<Storage>(`
    SELECT table, sum(rows)::UInt32 AS rows, sum(bytes_on_disk)::UInt32 AS bytes FROM system.parts
    WHERE active AND database = '${db.name}' GROUP BY table ORDER BY bytes DESC`)
  return tables
}

const runs: Run[] = []
try {
  for (const keptPercent of KEPT_PERCENTS) {
    const round = await playRound(keptPercent)
    round.forEach(print)
    runs.push(...round)
  }
  await saveResults('detection', { runs, storage: await storage() })
} finally {
  worker.kill()
  await worker.exited
  await recorder.stop()
  await ingest.stop()
  await database.stop()
  await db.drop()
  await rm(work, { recursive: true, force: true })
}
process.exit(0)
