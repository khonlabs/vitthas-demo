import { describe, expect, test } from 'bun:test'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { create, fromBinary, toBinary } from '@bufbuild/protobuf'
import { DEFAULT_SAMPLING_POLICY, type ReportDeployInput } from '@vitthas/contracts'
import type { Span } from '@vitthas/core'
import { createLogger } from '@vitthas/runtime'
import { API_KEY_HEADER, sdkFile } from '@vitthas/semantics'
import { createApp } from './app'
import {
  ExportTraceServiceRequestSchema,
  ExportTraceServiceResponseSchema,
} from './otlp/gen/opentelemetry/proto/collector/trace/v1/trace_service_pb'

const TRACE_ID = '5b8efff798038103d269b633813fc60c'
const SPAN_ID = 'eee19b7ec3c1b174'
const START = BigInt(Date.now()) * 1_000_000n
const attribute = (key: string, stringValue: string) => ({ key, value: { stringValue } })

const jsonBody = (span = {}) => ({
  resourceSpans: [
    {
      resource: { attributes: [attribute('service.name', 'shop'), attribute('service.version', '1.4.0')] },
      scopeSpans: [
        {
          spans: [
            {
              traceId: TRACE_ID,
              spanId: SPAN_ID,
              name: 'GET /orders',
              kind: 2,
              startTimeUnixNano: String(START),
              endTimeUnixNano: String(START + 25_500_000n),
              attributes: [
                attribute('fw.name', 'fastify'),
                { key: 'http.status_code', value: { intValue: '500' } },
              ],
              status: { code: 2 },
              events: [
                {
                  name: 'exception',
                  attributes: [
                    attribute('exception.type', 'TypeError'),
                    attribute('exception.message', 'boom'),
                  ],
                },
              ],
              ...span,
            },
          ],
        },
      ],
    },
  ],
})

const protobufBody = () =>
  toBinary(
    ExportTraceServiceRequestSchema,
    create(ExportTraceServiceRequestSchema, {
      resourceSpans: [
        {
          resource: {
            attributes: [
              { key: 'service.name', value: { value: { case: 'stringValue', value: 'shop' } } },
              { key: 'service.version', value: { value: { case: 'stringValue', value: '1.4.0' } } },
            ],
          },
          scopeSpans: [
            {
              spans: [
                {
                  traceId: Buffer.from(TRACE_ID, 'hex'),
                  spanId: Buffer.from(SPAN_ID, 'hex'),
                  name: 'GET /orders',
                  kind: 2,
                  startTimeUnixNano: START,
                  endTimeUnixNano: START + 25_500_000n,
                  attributes: [
                    { key: 'fw.name', value: { value: { case: 'stringValue', value: 'fastify' } } },
                    { key: 'http.response.status_code', value: { value: { case: 'intValue', value: 500n } } },
                  ],
                  status: { code: 2 },
                  events: [
                    {
                      name: 'exception',
                      attributes: [
                        {
                          key: 'exception.type',
                          value: { value: { case: 'stringValue', value: 'TypeError' } },
                        },
                        {
                          key: 'exception.message',
                          value: { value: { case: 'stringValue', value: 'boom' } },
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    }),
  )

function setup({ full = false, databaseDown = false, sdkDirectory = '' } = {}) {
  const received: Span[] = []
  const deploys: ReportDeployInput[] = []
  const keys = {
    resolve: async (key: string) => {
      if (databaseDown) throw new Error('Cannot connect to PostgreSQL')
      return key === 'vt_ok' ? { projectId: 'p1', policy: DEFAULT_SAMPLING_POLICY } : null
    },
  }
  const pipeline = {
    accepting: () => !full,
    accept: (_: string, spans: Span[]) => void received.push(...spans),
  }
  const app = createApp({
    keys,
    pipeline,
    reportDeploy: async (_, input) => void deploys.push(input),
    sdkDirectory,
    log: { ...createLogger('test'), error: () => {} },
  })
  const send = (
    body: string | Uint8Array<ArrayBuffer>,
    headers: Record<string, string> = {},
    path = '/v1/traces',
  ) =>
    app.fetch(
      new Request(`http://localhost${path}`, {
        method: 'POST',
        body,
        headers: { [API_KEY_HEADER]: 'vt_ok', 'content-type': 'application/json', ...headers },
      }),
    )
  return { app, received, deploys, send }
}

describe('POST /v1/traces', () => {
  test('protobuf, JSON with older attribute names, and gzip all give the same spans', async () => {
    const protobuf = { 'content-type': 'application/x-protobuf' }
    const receive = async (...message: Parameters<ReturnType<typeof setup>['send']>) => {
      const { received, send } = setup()
      expect((await send(...message)).status).toBe(200)
      return received[0]
    }
    const [first, second, third] = await Promise.all([
      receive(JSON.stringify(jsonBody())),
      receive(protobufBody(), protobuf),
      receive(Bun.gzipSync(protobufBody()), { ...protobuf, 'content-encoding': 'gzip' }),
    ])
    expect(first).toMatchObject({
      traceId: TRACE_ID,
      parentSpanId: null,
      service: 'shop',
      serviceVersion: '1.4.0',
      framework: 'fastify',
      layer: 'request',
      durationMs: 25.5,
      failed: true,
      exceptions: [{ type: 'TypeError', message: 'boom', stacktrace: '' }],
    })
    expect(second).toEqual(first!)
    expect(third).toEqual(first!)
  })

  test('invalid spans are skipped, and the answer says how many', async () => {
    const { received, send } = setup()
    const response = await send(JSON.stringify(jsonBody({ startTimeUnixNano: '1000', traceId: 'xyz' })))
    expect(await response.json()).toMatchObject({ partialSuccess: { rejectedSpans: '1' } })
    expect(received).toEqual([])
  })

  test('answers in protobuf when the request is protobuf', async () => {
    const response = await setup().send(protobufBody(), { 'content-type': 'application/x-protobuf' })
    expect(response.headers.get('content-type')).toBe('application/x-protobuf')
    const body = fromBinary(ExportTraceServiceResponseSchema, new Uint8Array(await response.arrayBuffer()))
    expect(body.partialSuccess).toBeUndefined()
  })

  test.each([
    ['a missing key', '{}', { [API_KEY_HEADER]: '' }, 401],
    ['a wrong key', '{}', { [API_KEY_HEADER]: 'vt_no' }, 401],
    ['broken JSON', '{', {}, 400],
    ['broken protobuf', 'not protobuf', { 'content-type': 'application/x-protobuf' }, 400],
    ['broken gzip', 'not gzip', { 'content-encoding': 'gzip' }, 400],
  ])('%s', async (_, body, headers, status) => {
    const response = await setup().send(body, headers as Record<string, string>)
    expect(response.status).toBe(status)
    expect(response.headers.get('content-type')).toContain('application/problem+json')
  })

  test('sending the same batch again after a lost answer gives the same answer without counting twice', async () => {
    const { received, send } = setup()
    const body = jsonBody()
    const { spans } = body.resourceSpans[0]!.scopeSpans[0]!
    spans.push({ ...spans[0]!, traceId: 'xyz' })
    const first = await send(JSON.stringify(body))
    const second = await send(JSON.stringify(body))
    expect(await second.json()).toEqual(await first.json())
    expect(received).toHaveLength(1)
  })

  test.each([
    ['a full backlog', { full: true }],
    ['an API key that cannot be checked because the database is down', { databaseDown: true }],
  ])('%s makes the SDK send again instead of losing the data', async (_, state) => {
    const { received, send } = setup(state)
    const response = await send(JSON.stringify(jsonBody()))
    expect(response.status).toBe(503)
    expect(response.headers.get('retry-after')).toBe('5')
    expect(received).toEqual([])
  })
})

describe('POST /v1/deploys', () => {
  test('accepts deploys from CI and requires only the service name and version', async () => {
    const { deploys, send } = setup()
    const response = await send(JSON.stringify({ service: 'shop', version: '1.5.0' }), {}, '/v1/deploys')
    expect(response.status).toBe(204)
    expect(deploys).toEqual([{ service: 'shop', version: '1.5.0', environment: 'default', filesChanged: [] }])
  })

  test('incomplete data names the wrong field, and an API key is required', async () => {
    const { send } = setup()
    const invalid = await send(JSON.stringify({ service: 'shop' }), {}, '/v1/deploys')
    expect(invalid.status).toBe(422)
    expect(await invalid.json()).toMatchObject({ property: '/version' })
    const body = JSON.stringify({ service: 'shop', version: '1' })
    expect((await send(body, { [API_KEY_HEADER]: 'vt_no' }, '/v1/deploys')).status).toBe(401)
  })
})

test('serves the SDK in every published version and no other file, without an API key', async () => {
  const sdkDirectory = await mkdtemp(join(tmpdir(), 'vitthas-sdk-'))
  await Promise.all([
    Bun.write(join(sdkDirectory, sdkFile('elysia')), 'current'),
    Bun.write(join(sdkDirectory, 'vitthas-elysia-0.0.1.tgz'), 'older'),
    Bun.write(join(sdkDirectory, 'secret.tgz'), 'secret'),
  ])
  const { app } = setup({ sdkDirectory })
  const get = async (file: string) => app.fetch(new Request(`http://localhost/sdk/${file}`))
  expect(await (await get(sdkFile('elysia'))).text()).toBe('current')
  expect(await (await get('vitthas-elysia-0.0.1.tgz')).text()).toBe('older')
  const refused = await Promise.all(['vitthas-elysia-0.0.2.tgz', 'secret.tgz', '..%2Fsecret.tgz'].map(get))
  expect(refused.map(({ status }) => status)).toEqual([404, 404, 404])
})
