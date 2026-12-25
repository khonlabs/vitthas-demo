import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { type ReportDeployInput, ReportDeployInputSchema } from '@vitthas/contracts'
import type { Logger } from '@vitthas/runtime'
import { API_KEY_HEADER } from '@vitthas/semantics'
import { Elysia, ElysiaError, HTTPError, problem } from 'elysia'
import type { KeyResolver } from './api-keys'
import { decodeTraces, MalformedPayload } from './otlp/decode'
import { normalizeTraces } from './otlp/normalize'
import { exportResponse, type OtlpFormat } from './otlp/response'
import type { Pipeline } from './pipeline/pipeline'
import { RecentMap } from './recent-map'

export const MAX_BODY_BYTES = 16 * 1024 * 1024

class Unauthorized extends HTTPError.id('unauthorized', 401) {
  readonly detail = `The API key in the ${API_KEY_HEADER} header is wrong or has been revoked`
}
/* OTLP exporters in every language retry on 503 with `retry-after`. On 500 they drop the batch at once. */
const RETRY_LATER = { 'retry-after': '5' }
class Overloaded extends HTTPError.id('overloaded', 503) {
  readonly detail = 'The processing backlog is full. Send again later.'
  readonly headers = RETRY_LATER
}
class KeyCheckUnavailable extends HTTPError.id('key-check-unavailable', 503) {
  readonly detail = 'The API key cannot be checked right now. Send again later.'
  readonly headers = RETRY_LATER
}

/** Recently received batches, enough to cover the time in which SDKs still retry */
const REMEMBERED_PAYLOADS = 10_000

type Dependencies = {
  keys: Pick<KeyResolver, 'resolve'>
  pipeline: Pick<Pipeline, 'accepting' | 'accept'>
  reportDeploy: (projectId: string, input: ReportDeployInput) => Promise<void>
  /** Folder of the files made by `scripts/pack-sdk.ts` */
  sdkDirectory: string
  log: Logger
}

/**
 * Serves the SDK from the same place that receives traces, so it installs without an account or a registry.
 * Older versions stay available, because an app installs the exact file it has locked.
 */
const SDK_FILE = /^vitthas-[a-z]+-\d+\.\d+\.\d+\.tgz$/

const formatOf = (headers: Headers): OtlpFormat =>
  headers.get('content-type')?.includes('json') ? 'json' : 'protobuf'

async function readBody(request: Request) {
  const body = new Uint8Array(await request.arrayBuffer())
  if (request.headers.get('content-encoding') !== 'gzip') return body
  try {
    return new Uint8Array(gunzipSync(body, { maxOutputLength: MAX_BODY_BYTES }))
  } catch (cause) {
    throw new MalformedPayload('Cannot decompress the gzip data, or it is too large', { cause })
  }
}

export function createApp({ keys, pipeline, reportDeploy, sdkDirectory, log }: Dependencies) {
  /** How many spans of each batch were rejected */
  const received = new RecentMap<number>(REMEMBERED_PAYLOADS)

  const authenticate = async (request: Request) => {
    const owner = await keys.resolve(request.headers.get(API_KEY_HEADER) ?? '').catch((error) => {
      log.error('Could not check the API key', { error })
      throw new KeyCheckUnavailable()
    })
    if (!owner) throw new Unauthorized()
    return owner.projectId
  }

  /** An SDK that gets no answer sends the same bytes again. Processing them again would count a request twice. */
  const receiveOnce = (projectId: string, body: Uint8Array, format: OtlpFormat) => {
    const payload = `${projectId}:${Bun.hash(body)}`
    const known = received.get(payload)
    if (known !== undefined) return known
    if (!pipeline.accepting()) throw new Overloaded()
    const { spans, rejected } = normalizeTraces(decodeTraces(body, format))
    pipeline.accept(projectId, spans)
    received.set(payload, rejected)
    return rejected
  }

  return new Elysia()
    .onError(Error, ({ error }) => {
      if (error instanceof HTTPError || error instanceof ElysiaError) return
      log.error('Could not receive data', { error })
      return problem(500)
    })
    .get('/health', () => ({ status: 'ok' }))
    .get('/sdk/:file', async ({ params, status }) => {
      if (!SDK_FILE.test(params.file)) return status(404)
      const file = Bun.file(join(sdkDirectory, params.file))
      return (await file.exists()) ? new Response(file) : status(404)
    })
    .post('/v1/traces', { parse: 'none' }, async ({ request }) => {
      const projectId = await authenticate(request)
      const format = formatOf(request.headers)
      return exportResponse(format, receiveOnce(projectId, await readBody(request), format))
    })
    .post('/v1/deploys', { body: ReportDeployInputSchema }, async ({ request, body, status }) => {
      await reportDeploy(await authenticate(request), body)
      return status(204)
    })
}
