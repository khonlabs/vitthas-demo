/**
 * Measures how much slower the SDK makes an app and how much CPU it adds. Needs Docker, at least 4 CPUs and an idle machine.
 *
 * Every round measures every variant in random order and compares within the round, so drift of the machine cancels out.
 *
 *   bun run eval:overhead                 6 rounds, about 45 minutes
 *   bun run eval:overhead --rounds 1      checks that every variant works
 */
import { createHmac } from 'node:crypto'
import { cp, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { ADAPTERS, SDK_VERSION, sdkFile } from '@vitthas/semantics'
import { $ } from 'bun'
import { saveResults } from '../lib/results'
import { shuffled } from '../lib/statistics'
import {
  type App,
  APPS,
  type Load,
  type OverheadResults,
  type Peak,
  type Route,
  ROUTES,
  type Sample,
  type Variant,
  VARIANTS,
} from './cases'
import { startCollector } from './collector'
import { cleanUp, runK6, startApp, startDatabase, stayOffAppCpu } from './docker'

const STEADY = { RATE: 100, SECONDS: 10 }
const PEAK = { SECONDS: 3 }
const WARM_UP = { SECONDS: 4 }
/** SDKs export every second. The last batch of one phase must not count towards the next. */
const EXPORT_MS = 1_300

const { values } = parseArgs({ options: { rounds: { type: 'string', default: '6' } } })
const rounds = Number(values.rounds)

const directory = import.meta.dir
const payload = 'user-1'
const TOKEN = `${payload}.${createHmac('sha256', 'overhead-evaluation').update(payload).digest('base64url')}`

const imageOf = (runtime: 'bun' | 'node') => `vitthas-overhead:${runtime}`

/** The SDK comes from the files that ingest serves, so this measures what users install. */
async function buildImages() {
  const root = join(directory, '../..')
  await $`bun run --filter @vitthas/ingest sdk`.cwd(root).quiet()
  const context = await mkdtemp(join(tmpdir(), 'vitthas-overhead-'))
  try {
    for (const file of ['package.json', 'bun.lock', 'tsconfig.json', 'src'])
      await cp(join(directory, 'app', file), join(context, file), { recursive: true })
    for (const adapter of ADAPTERS)
      await cp(join(root, 'apps/ingest/dist/sdk', sdkFile(adapter)), join(context, 'sdk', sdkFile(adapter)))
    for (const runtime of ['bun', 'node'] as const)
      await $`docker build --quiet --file ${directory}/Dockerfile --target ${runtime} --tag ${imageOf(runtime)} ${context}`.quiet()
  } finally {
    await rm(context, { recursive: true })
  }
}

const AUTO_INSTRUMENTATION = '@opentelemetry/auto-instrumentations-node/register'

/** Standard OpenTelemetry follows each framework's own docs: a plugin for Elysia, a preload for NestJS. */
function launchOf(app: App, variant: Variant): [image: string, command: string[]] {
  const preload = (flag: string) => (variant === 'opentelemetry' ? [flag, AUTO_INSTRUMENTATION] : [])
  if (app === 'elysia-bun') return [imageOf('bun'), ['bun', 'src/elysia.ts']]
  if (app === 'nestjs-bun') return [imageOf('bun'), ['bun', ...preload('--preload'), 'src/nestjs.ts']]
  return [imageOf('node'), ['node', ...preload('--require'), 'dist/nestjs.cjs']]
}

const collector = startCollector()

const telemetryEnv = (variant: Variant) => ({
  TELEMETRY: variant === 'silent' ? 'vitthas' : variant,
  OTEL_SERVICE_NAME: 'shop',
  OTEL_EXPORTER_OTLP_ENDPOINT: variant === 'silent' ? collector.silentUrl : collector.url,
  OTEL_EXPORTER_OTLP_HEADERS: 'x-vitthas-key=evaluation',
  // Standard OpenTelemetry sends only traces, in the same format as our SDK, so only the way of collecting differs.
  OTEL_EXPORTER_OTLP_PROTOCOL: 'http/json',
  OTEL_EXPORTER_OTLP_COMPRESSION: 'gzip',
  OTEL_METRICS_EXPORTER: 'none',
  OTEL_LOGS_EXPORTER: 'none',
})

async function measure(round: number, app: App, variant: Variant): Promise<Sample> {
  const container = await startApp(...launchOf(app, variant), telemetryEnv(variant))
  const load = async (env: Record<string, string | number>) => {
    collector.take()
    const [before, startedAt] = [await container.usage(), performance.now()]
    const result: Load = await runK6(join(directory, 'load.js'), { TARGET: container.url, TOKEN, ...env })
    await Bun.sleep(EXPORT_MS)
    const after = await container.usage()
    const cpuMs = after.cpuMs - before.cpuMs
    return { ...result, cpuMs, elapsedMs: performance.now() - startedAt, telemetry: collector.take() }
  }

  try {
    // At first the JIT is still cold and the database connections are not open yet.
    await load({ ROUTES: ROUTES.join(), ...WARM_UP })
    const steady = await load({ ROUTES: ROUTES.join(), ...STEADY })
    const peak = {} as Record<Route, Peak>
    for (const route of ROUTES) {
      const { requests, perSecond, failed, cpuMs, telemetry } = await load({ ROUTES: route, ...PEAK })
      peak[route] = {
        perSecond,
        failed,
        cpuUs: (cpuMs * 1000) / requests,
        cpuShare: cpuMs / ((requests / perSecond) * 1000),
        spansPerRequest: telemetry.spans / requests,
      }
    }
    return {
      round,
      app,
      variant,
      steady: {
        failed: steady.failed,
        latencyMs: steady.latencyMs,
        cpuShare: steady.cpuMs / steady.elapsedMs,
        spansPerRequest: steady.telemetry.spans / steady.requests,
        bytesPerRequest: steady.telemetry.bytes / steady.requests,
      },
      peak,
      memoryMb: (await container.usage()).memoryMb,
    }
  } catch (error) {
    throw new Error(`Measuring ${app} with ${variant} failed\n${await container.logs()}`, { cause: error })
  } finally {
    await container.stop()
  }
}

await stayOffAppCpu()
await buildImages()
await startDatabase(directory)
const cases = APPS.flatMap((app) => VARIANTS.map((variant) => ({ app, variant })))
const samples: Sample[] = []
try {
  for (let round = 1; round <= rounds; round++) {
    for (const { app, variant } of shuffled(cases)) {
      const sample = await measure(round, app, variant)
      samples.push(sample)
      const { order } = sample.steady.latencyMs
      console.log(
        `Round ${round}/${rounds} ${app} ${variant}: order p50 ${order!.p50.toFixed(2)} ms, CPU ${sample.peak.order.cpuUs.toFixed(0)} µs`,
      )
    }
    // Save after every round, so an interrupted run keeps the finished rounds.
    await saveResults<OverheadResults>('overhead', { sdkVersion: SDK_VERSION, samples })
  }
} finally {
  await cleanUp()
  await collector.stop()
}
process.exit(0)
