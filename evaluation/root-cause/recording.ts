import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { API_KEY_HEADER } from '@vitthas/semantics'
import type { Service } from '../incidents/incidents'
import type { Played } from '../incidents/play'
import { SERVICES } from '../incidents/repository'

const DIRECTORY = join(import.meta.dir, 'recordings')

/** One incident that happened to the real app. Every participant sees the same data, whatever day they take part. */
export type Recording = {
  incident: string
  played: Played
  logs: Record<Service, string>
  /** Everything the SDK sent, in order. */
  exports: string[]
}

const fileOf = (incident: string) => Bun.file(join(DIRECTORY, `${incident}.json.zst`))

/** Stands in for ingest: keeps a copy and passes it on. Shops identify themselves in the first part of the path. */
export function startRecorder(endpoint: string) {
  const exports = new Map<string, string[]>()
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const [, shop = '', ...path] = new URL(request.url).pathname.split('/')
      const body = await request.arrayBuffer()
      const kept = exports.get(shop) ?? []
      kept.push(new TextDecoder().decode(Bun.gunzipSync(new Uint8Array(body))))
      exports.set(shop, kept)
      return fetch(`${endpoint}/${path.join('/')}`, { method: 'POST', headers: request.headers, body })
    },
  })
  return {
    endpointOf: (shop: string) => `http://localhost:${server.port}/${shop}`,
    async save(shop: string, { incident, played, logs }: { incident: string; played: Played; logs: string }) {
      const read = async (service: Service) =>
        [service, await Bun.file(join(logs, `${service}.log`)).text()] as const
      const recording: Recording = {
        incident,
        played,
        logs: Object.fromEntries(await Promise.all(SERVICES.map(read))) as Recording['logs'],
        exports: exports.get(shop) ?? [],
      }
      await mkdir(DIRECTORY, { recursive: true })
      await fileOf(incident).write(await Bun.zstdCompress(JSON.stringify(recording), { level: 19 }))
    },
    stop: () => server.stop(true),
  }
}

/** A recorded incident, moved in time so that it just ended at `endedAt`. Traces and logs still agree with each other. */
export async function loadRecording(incident: string, endedAt: number): Promise<Recording> {
  const saved = await Bun.zstdDecompress(await fileOf(incident).bytes())
  const recording: Recording = JSON.parse(saved.toString())
  const shift = Math.round(endedAt - recording.played.endedAt)
  const nanos = BigInt(shift) * 1_000_000n
  const { played, logs } = recording
  return {
    incident,
    played: {
      startedAt: played.startedAt + shift,
      incidentAt: played.incidentAt && played.incidentAt + shift,
      endedAt: played.endedAt + shift,
      deploys: played.deploys.map((deploy) => ({ ...deploy, at: deploy.at + shift })),
    },
    logs: {
      catalog: shiftLog(logs.catalog, shift),
      orders: shiftLog(logs.orders, shift),
    },
    exports: recording.exports.map((body) =>
      body.replace(/(imeUnixNano":")(\d+)/g, (_, key, time) => `${key}${BigInt(time) + nanos}`),
    ),
  }
}

const shiftLog = (log: string, shift: number) =>
  log.replace(/(?<="time":")[^"]+/g, (time) => new Date(Date.parse(time) + shift).toISOString())

export async function replay({ exports }: Recording, endpoint: string, apiKey: string) {
  for (const body of exports) {
    const response = await fetch(`${endpoint}/v1/traces`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [API_KEY_HEADER]: apiKey },
      body,
    })
    if (!response.ok) throw new Error(`Ingest answered ${response.status}: ${await response.text()}`)
  }
}
