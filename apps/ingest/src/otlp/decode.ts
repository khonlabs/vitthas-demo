import { fromBinary } from '@bufbuild/protobuf'
import { HTTPError } from 'elysia'
import { ExportTraceServiceRequestSchema } from './gen/opentelemetry/proto/collector/trace/v1/trace_service_pb'
import type { AnyValue, KeyValue } from './gen/opentelemetry/proto/common/v1/common_pb'
import type { Attributes, OtlpEvent, OtlpResourceSpans, OtlpSpan } from './message'
import type { OtlpFormat } from './response'

export class MalformedPayload extends HTTPError.id('malformed-payload', 400) {}

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex')

/* ---------- protobuf ---------- */

function protobufValue(value: AnyValue | undefined): string {
  const inner = value?.value
  if (!inner?.case) return ''
  switch (inner.case) {
    case 'arrayValue':
      return JSON.stringify(inner.value.values.map(protobufValue))
    case 'kvlistValue':
      return JSON.stringify(protobufAttributes(inner.value.values))
    case 'bytesValue':
      return Buffer.from(inner.value).toString('base64')
    default:
      return String(inner.value)
  }
}

const protobufAttributes = (attributes: KeyValue[]): Attributes =>
  Object.fromEntries(attributes.map(({ key, value }) => [key, protobufValue(value)]))

function decodeProtobuf(body: Uint8Array): OtlpResourceSpans[] {
  return fromBinary(ExportTraceServiceRequestSchema, body).resourceSpans.map(({ resource, scopeSpans }) => ({
    resource: protobufAttributes(resource?.attributes ?? []),
    spans: scopeSpans.flatMap(({ spans }) =>
      spans.map(
        (span): OtlpSpan => ({
          traceId: hex(span.traceId),
          spanId: hex(span.spanId),
          parentSpanId: hex(span.parentSpanId),
          name: span.name,
          kind: span.kind,
          startNano: span.startTimeUnixNano,
          endNano: span.endTimeUnixNano,
          attributes: protobufAttributes(span.attributes),
          statusCode: span.status?.code ?? 0,
          statusMessage: span.status?.message ?? '',
          events: span.events.map((event) => ({
            name: event.name,
            attributes: protobufAttributes(event.attributes),
          })),
        }),
      ),
    ),
  }))
}

/* ---------- JSON ---------- */

/* OTLP/JSON differs from the standard protobuf JSON: ids are hex and enums are numbers, so convert them here */

type JsonValue = {
  stringValue?: string
  boolValue?: boolean
  intValue?: string | number
  doubleValue?: number
  bytesValue?: string
  arrayValue?: { values?: JsonValue[] }
  kvlistValue?: { values?: JsonKeyValue[] }
}
type JsonKeyValue = { key: string; value?: JsonValue }
type JsonSpan = {
  traceId?: string
  spanId?: string
  parentSpanId?: string
  name?: string
  kind?: number
  startTimeUnixNano?: string | number
  endTimeUnixNano?: string | number
  attributes?: JsonKeyValue[]
  status?: { code?: number; message?: string }
  events?: { name?: string; attributes?: JsonKeyValue[] }[]
}
type JsonRequest = {
  resourceSpans?: { resource?: { attributes?: JsonKeyValue[] }; scopeSpans?: { spans?: JsonSpan[] }[] }[]
}

function jsonValue(value: JsonValue | undefined): string {
  if (!value) return ''
  if (value.arrayValue) return JSON.stringify((value.arrayValue.values ?? []).map(jsonValue))
  if (value.kvlistValue) return JSON.stringify(jsonAttributes(value.kvlistValue.values))
  return String(
    value.stringValue ?? value.intValue ?? value.doubleValue ?? value.boolValue ?? value.bytesValue ?? '',
  )
}

const jsonAttributes = (attributes: JsonKeyValue[] = []): Attributes =>
  Object.fromEntries(attributes.map(({ key, value }) => [key, jsonValue(value)]))

function decodeJson(body: Uint8Array): OtlpResourceSpans[] {
  const request: JsonRequest = JSON.parse(new TextDecoder().decode(body))
  return (request.resourceSpans ?? []).map(({ resource, scopeSpans = [] }) => ({
    resource: jsonAttributes(resource?.attributes),
    spans: scopeSpans.flatMap(({ spans = [] }) =>
      spans.map(
        (span): OtlpSpan => ({
          traceId: (span.traceId ?? '').toLowerCase(),
          spanId: (span.spanId ?? '').toLowerCase(),
          parentSpanId: (span.parentSpanId ?? '').toLowerCase(),
          name: String(span.name ?? ''),
          kind: span.kind ?? 0,
          startNano: BigInt(span.startTimeUnixNano ?? 0),
          endNano: BigInt(span.endTimeUnixNano ?? 0),
          attributes: jsonAttributes(span.attributes),
          statusCode: span.status?.code ?? 0,
          statusMessage: String(span.status?.message ?? ''),
          events: (span.events ?? []).map(
            (event): OtlpEvent => ({ name: event.name ?? '', attributes: jsonAttributes(event.attributes) }),
          ),
        }),
      ),
    ),
  }))
}

export function decodeTraces(body: Uint8Array, format: OtlpFormat) {
  try {
    return format === 'json' ? decodeJson(body) : decodeProtobuf(body)
  } catch (cause) {
    throw new MalformedPayload('Cannot read the OTLP data', { cause })
  }
}
