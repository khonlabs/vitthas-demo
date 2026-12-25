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

// biome-ignore lint/suspicious/noExplicitAny: โครงของ OTLP JSON มาจากภายนอก
function decodeSpans(payload: any): CollectedSpan[] {
  // biome-ignore lint/suspicious/noExplicitAny: เหมือนข้างบน
  return payload.resourceSpans.flatMap(({ resource, scopeSpans }: any) =>
    // biome-ignore lint/suspicious/noExplicitAny: เหมือนข้างบน
    scopeSpans.flatMap(({ spans }: any) =>
      // biome-ignore lint/suspicious/noExplicitAny: เหมือนข้างบน
      spans.map((span: any): CollectedSpan => {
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
            .filter((event: { name: string }) => event.name === 'exception')
            .map((event: { attributes: Encoded }) => decode(event.attributes)),
          resource: decode(resource.attributes),
          startNano,
        }
      }),
    ),
  )
}

/** ตัวรับ OTLP ในโปรเซสของเทสต์ ตอบ 401 เมื่อ key ไม่ตรงเหมือนตัวจริง */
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
    /** span ทั้งหมดที่ `find` เลือก รอจนกว่าจะมีอย่างน้อยหนึ่งตัว */
    waitFor(find: (spans: CollectedSpan[]) => CollectedSpan[] | undefined, timeoutMs = 10_000) {
      const { promise, resolve, reject } = Promise.withResolvers<CollectedSpan[]>()
      const check = () => {
        const found = find(spans)
        if (!found?.length) return
        waiting.delete(check)
        clearTimeout(timer)
        resolve(found)
      }
      const timer = setTimeout(() => reject(new Error('ไม่ได้รับ trace ที่รออยู่')), timeoutMs)
      waiting.add(check)
      check()
      return promise
    },
    stop: () => server.stop(true),
  }
}

/** trace หนึ่งเส้นเป็นข้อความที่อ่านลำดับและการซ้อนได้ในครั้งเดียว บรรทัดละ `ชั้น ชื่อ` */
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

/** Node.js อ่าน TypeScript ของ package ใน repository ไม่ได้ จึงรวมเป็นไฟล์เดียวโดยเหลือ library ไว้ข้างนอก */
async function buildForNode(file: string) {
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

const API_KEY = 'test-key'

/** port ที่ว่างอยู่ตอนนี้ */
async function freePort() {
  const server = Bun.serve({ port: 0, fetch: () => new Response() })
  const { port } = server
  await server.stop(true)
  return String(port)
}

/**
 * รันแอปตัวอย่างเป็นโปรเซสแยก เพราะ SDK แก้ module ของทั้งโปรเซสและเริ่มได้ครั้งเดียว
 * ไฟล์ต้องอยู่ใน `tests/` ของ package รับคำขอที่ `PORT` แล้วพิมพ์ `listening` เมื่อพร้อม
 */
export async function launchTracedApp(file: string, { runtime = 'bun', env }: LaunchOptions = {}) {
  const collector = startCollector(API_KEY)
  const port = await freePort()
  const entry = runtime === 'node' ? await buildForNode(file) : file
  const app = Bun.spawn([runtime, entry], {
    // โฟลเดอร์ของ package เหมือนแอปจริง เพราะ Bun อ่านวิธีแปลง decorator จาก tsconfig ในโฟลเดอร์ที่รัน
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
      if (logs.includes('listening')) ready.resolve()
    }
  }
  const drained = Promise.all([read(app.stdout), read(app.stderr)])
  drained.then(() => ready.reject(new Error(`แอปจบก่อนพร้อมรับคำขอ\n${logs}`)))
  await ready.promise
  const url = `http://localhost:${port}`

  return {
    url,
    collector,
    get logs() {
      return logs
    },
    /** เรียกแอปหนึ่งครั้งแล้วรอ trace ของคำขอนั้น */
    async request(path: string, init?: RequestInit) {
      const traceId = crypto.randomUUID().replaceAll('-', '')
      const headers = new Headers(init?.headers)
      headers.set('traceparent', `00-${traceId}-00f067aa0ba902b7-01`)
      const response = await fetch(url + path, { ...init, headers })
      const body = await response.text()
      const spans = await collector.waitFor((all) => {
        const trace = all.filter((span) => span.traceId === traceId)
        return trace.some((span) => span.kind === 'server') ? trace : undefined
      })
      return { status: response.status, body, spans, outline: outline(spans) }
    },
    /** ปิดด้วยสัญญาณแล้วรอจนโปรเซสจบ */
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
