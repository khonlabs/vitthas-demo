import { dirname, join } from 'node:path'
import { inferLayer, type SpanKind } from '@vitthas/core'
import { API_KEY_HEADER, FW } from '@vitthas/semantics'

type Attributes = Record<string, string>
type Encoded = { key: string; value: Record<string, unknown> }[]

export type CollectedSpan = {
  traceId: string
  id: string
  parentId: string | undefined
  name: string
  kind: SpanKind
  layer: string
  native: string
  durationMs: number
  failed: boolean
  statusMessage: string
  attributes: Attributes
  exceptions: Attributes[]
  resource: Attributes
  startNano: bigint
}

const KINDS: SpanKind[] = ['internal', 'internal', 'server', 'client', 'producer', 'consumer']

const decode = (attributes: Encoded = []): Attributes =>
  Object.fromEntries(attributes.map(({ key, value }) => [key, String(Object.values(value)[0])]))

/** The parts of OTLP JSON that the tests read */
type Payload = {
  resourceSpans: { resource: { attributes: Encoded }; scopeSpans: { spans: EncodedSpan[] }[] }[]
}
type EncodedSpan = {
  traceId: string
  spanId: string
  parentSpanId?: string
  name: string
  kind: number
  startTimeUnixNano: string
  endTimeUnixNano: string
  attributes?: Encoded
  status?: { code?: number; message?: string }
  events?: { name: string; attributes?: Encoded }[]
}

function decodeSpans(payload: Payload): CollectedSpan[] {
  return payload.resourceSpans.flatMap(({ resource, scopeSpans }) =>
    scopeSpans.flatMap(({ spans }) =>
      spans.map((span): CollectedSpan => {
        const attributes = decode(span.attributes)
        const kind = KINDS[span.kind] ?? 'internal'
        const startNano = BigInt(span.startTimeUnixNano)
        return {
          traceId: span.traceId,
          id: span.spanId,
          parentId: span.parentSpanId || undefined,
          name: span.name,
          kind,
          layer: inferLayer(kind, attributes),
          native: attributes[FW.native] ?? '',
          durationMs: Number(BigInt(span.endTimeUnixNano) - startNano) / 1e6,
          failed: span.status?.code === 2,
          statusMessage: span.status?.message ?? '',
          attributes,
          exceptions: (span.events ?? [])
            .filter((event) => event.name === 'exception')
            .map((event) => decode(event.attributes)),
          resource: decode(resource.attributes),
          startNano,
        }
      }),
    ),
  )
}

/** An OTLP receiver inside the test process. Answers 401 for a wrong key, like the real one. */
function startCollector(apiKey: string) {
  const spans: CollectedSpan[] = []
  const waiting = new Set<() => void>()
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      if (request.headers.get(API_KEY_HEADER) !== apiKey) return new Response(null, { status: 401 })
      const body = new Uint8Array(await request.arrayBuffer())
      const json = request.headers.get('content-encoding') === 'gzip' ? Bun.gunzipSync(body) : body
      spans.push(...decodeSpans(JSON.parse(new TextDecoder().decode(json))))
      for (const check of waiting) check()
      return Response.json({})
    },
  })
  return {
    url: `http://localhost:${server.port}`,
    spans,
    /** Every span that `find` picks. Waits until there is at least one. */
    waitFor(find: (spans: CollectedSpan[]) => CollectedSpan[] | undefined, timeoutMs = 10_000) {
      const { promise, resolve, reject } = Promise.withResolvers<CollectedSpan[]>()
      const check = () => {
        const found = find(spans)
        if (!found?.length) return
        waiting.delete(check)
        clearTimeout(timer)
        resolve(found)
      }
      const timer = setTimeout(() => reject(new Error('The expected trace never arrived')), timeoutMs)
      waiting.add(check)
      check()
      return promise
    },
    stop: () => server.stop(true),
  }
}

/** One trace as text that shows order and nesting at a glance, with `layer name` on each line */
export function outline(spans: CollectedSpan[]) {
  const ids = new Set(spans.map((span) => span.id))
  const childrenOf = Map.groupBy(spans, (span) => (ids.has(span.parentId ?? '') ? span.parentId : undefined))
  const lines = (parent: string | undefined, depth: number): string[] =>
    (childrenOf.get(parent) ?? [])
      .toSorted((a, b) => Number(a.startNano - b.startNano))
      .flatMap((span) => [`${'  '.repeat(depth)}${span.layer} ${span.name}`, ...lines(span.id, depth + 1)])
  return lines(undefined, 0)
}

type LaunchOptions = {
  runtime?: 'bun' | 'node'
  env?: Record<string, string>
}

/** Node.js cannot read the TypeScript of packages in this repository, so bundle it into one file and leave libraries out */
async function bundle(file: string) {
  const { outputs } = await Bun.build({
    entrypoints: [file],
    outdir: join(dirname(file), '.built'),
    naming: '[name].mjs',
    target: 'node',
    plugins: [
      {
        name: 'external-libraries',
        setup: (build) =>
          void build.onResolve({ filter: /^[^./]/ }, ({ path }) =>
            path.startsWith('@vitthas/') ? undefined : { path, external: true },
          ),
      },
    ],
  })
  return outputs[0]!.path
}

const bundles = new Map<string, Promise<string>>()

/** Tests start apps at the same time. Bundling again would empty the file that another app is about to read. */
function buildForNode(file: string) {
  const built = bundles.get(file) ?? bundle(file)
  bundles.set(file, built)
  return built
}

const API_KEY = 'test-key'

/** Below the ports that the system gives to `port: 0`, or another server could take one before the app opens it */
let nextPort = 20_000 + Math.floor(Math.random() * 10_000)

/** A port that is free right now */
export async function freePort(): Promise<string> {
  const port = nextPort++
  try {
    await Bun.serve({ port, fetch: () => new Response() }).stop(true)
    return String(port)
  } catch {
    return freePort()
  }
}

/** The whole line, because an app that fails to start prints its own source, with this word in it */
const READY = /^listening$/m

/**
 * Runs a sample app as a separate process, because the SDK patches modules of the whole process and starts only once.
 * The file must be in the `tests/` folder of a package, listen on `PORT` and print `listening` when ready.
 */
export async function launchTracedApp(file: string, { runtime = 'bun', env }: LaunchOptions = {}) {
  const collector = startCollector(API_KEY)
  const port = await freePort()
  const entry = runtime === 'node' ? await buildForNode(file) : file
  const app = Bun.spawn([runtime, entry], {
    // The package folder, like a real app, because Bun reads the decorator settings from the tsconfig in the working folder
    cwd: join(dirname(file), '..'),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: port,
      OTEL_SERVICE_NAME: 'fixture',
      OTEL_EXPORTER_OTLP_ENDPOINT: collector.url,
      OTEL_EXPORTER_OTLP_HEADERS: `${API_KEY_HEADER}=${API_KEY}`,
      ...env,
    },
    stdout: 'pipe',
    stderr: 'pipe',
  })
  let logs = ''
  const ready = Promise.withResolvers<void>()
  const read = async (stream: ReadableStream<Uint8Array>) => {
    const decoder = new TextDecoder()
    for await (const chunk of stream) {
      logs += decoder.decode(chunk, { stream: true })
      if (READY.test(logs)) ready.resolve()
    }
  }
  const drained = Promise.all([read(app.stdout), read(app.stderr)])
  void drained.then(() => ready.reject(new Error(`The app exited before it was ready\n${logs}`)))
  await ready.promise
  const url = `http://localhost:${port}`

  return {
    url,
    collector,
    get logs() {
      return logs
    },
    /** Calls the app once and waits for the trace of that request */
    async request(path: string, init?: RequestInit) {
      const traceId = crypto.randomUUID().replaceAll('-', '')
      const headers = new Headers(init?.headers)
      headers.set('traceparent', `00-${traceId}-00f067aa0ba902b7-01`)
      const response = await fetch(url + path, { ...init, headers })
      const body = await response.text()
      const spans = await collector.waitFor((all) => {
        const trace = all.filter((span) => span.traceId === traceId)
        return trace.some((span) => span.layer === 'request' && span.kind === 'server') ? trace : undefined
      })
      return { status: response.status, body, spans, outline: outline(spans) }
    },
    /** Stops it with a signal and waits for the process to exit */
    async stop(signal: NodeJS.Signals = 'SIGTERM') {
      app.kill(signal)
      await app.exited
      await drained
      return app.signalCode ?? app.exitCode
    },
    async [Symbol.asyncDispose]() {
      app.kill('SIGKILL')
      await app.exited
      await collector.stop()
    },
  }
}

export type TracedApp = Awaited<ReturnType<typeof launchTracedApp>>
