import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { type ReportDeployInput, ReportDeployInputSchema } from '@vitthas/contracts'
import type { Logger } from '@vitthas/runtime'
import { ADAPTERS, API_KEY_HEADER, sdkFile } from '@vitthas/semantics'
import { Elysia, ElysiaError, HTTPError, problem } from 'elysia'
import type { KeyResolver } from './api-keys'
import { decodeTraces, MalformedPayload } from './otlp/decode'
import { normalizeTraces } from './otlp/normalize'
import { exportResponse, type OtlpFormat } from './otlp/response'
import type { Pipeline } from './pipeline/pipeline'

export const MAX_BODY_BYTES = 16 * 1024 * 1024

class Unauthorized extends HTTPError.id('unauthorized', 401) {
  readonly detail = `API key ใน header ${API_KEY_HEADER} ไม่ถูกต้องหรือถูกยกเลิกแล้ว`
}
/** OTLP exporter ทุกภาษาลองส่งใหม่เองเมื่อได้ 503 พร้อม `retry-after` */
class Overloaded extends HTTPError.id('overloaded', 503) {
  readonly detail = 'ข้อมูลค้างประมวลผลเต็มแล้ว ลองส่งใหม่อีกครั้ง'
  readonly headers = { 'retry-after': '5' }
}

type Dependencies = {
  keys: Pick<KeyResolver, 'resolve'>
  pipeline: Pick<Pipeline, 'accept'>
  reportDeploy: (projectId: string, input: ReportDeployInput) => Promise<void>
  /** โฟลเดอร์ของไฟล์ที่ `scripts/pack-sdk.ts` สร้าง */
  sdkDirectory: string
  log: Logger
}

/** แจก SDK จากที่เดียวกับที่รับ trace ผู้ใช้จึงได้รุ่นที่ตรงกันด้วยคำสั่งเดียว */
const SDK_FILES = ADAPTERS.map(sdkFile)

const formatOf = (headers: Headers): OtlpFormat =>
  headers.get('content-type')?.includes('json') ? 'json' : 'protobuf'

async function readBody(request: Request) {
  const body = new Uint8Array(await request.arrayBuffer())
  if (request.headers.get('content-encoding') !== 'gzip') return body
  try {
    return new Uint8Array(gunzipSync(body, { maxOutputLength: MAX_BODY_BYTES }))
  } catch (cause) {
    throw new MalformedPayload('คลาย gzip ไม่ได้หรือข้อมูลใหญ่เกินกำหนด', { cause })
  }
}

export function createApp({ keys, pipeline, reportDeploy, sdkDirectory, log }: Dependencies) {
  const authenticate = async (request: Request) => {
    const owner = await keys.resolve(request.headers.get(API_KEY_HEADER) ?? '')
    if (!owner) throw new Unauthorized()
    return owner.projectId
  }

  return new Elysia()
    .onError(Error, ({ error }) => {
      if (error instanceof HTTPError || error instanceof ElysiaError) return
      log.error('รับข้อมูลไม่สำเร็จ', { error })
      return problem(500)
    })
    .get('/health', () => ({ status: 'ok' }))
    .get('/sdk/:file', ({ params, status }) => {
      if (!SDK_FILES.includes(params.file)) return status(404)
      return new Response(Bun.file(join(sdkDirectory, params.file)))
    })
    .post('/v1/traces', { parse: 'none' }, async ({ request }) => {
      const projectId = await authenticate(request)
      const format = formatOf(request.headers)
      const { spans, rejected } = normalizeTraces(decodeTraces(await readBody(request), format))
      if (!pipeline.accept(projectId, spans)) throw new Overloaded()
      return exportResponse(format, rejected)
    })
    .post('/v1/deploys', { body: ReportDeployInputSchema }, async ({ request, body, status }) => {
      await reportDeploy(await authenticate(request), body)
      return status(204)
    })
}
