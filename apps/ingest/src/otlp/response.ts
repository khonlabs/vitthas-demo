import { create, toBinary } from '@bufbuild/protobuf'
import { ExportTraceServiceResponseSchema } from './gen/opentelemetry/proto/collector/trace/v1/trace_service_pb'

export type OtlpFormat = 'protobuf' | 'json'

/** An empty ExportTraceServiceResponse means everything was accepted. Most SDKs show errorMessage in the log of the user's app. */
export function exportResponse(format: OtlpFormat, rejectedSpans: number) {
  const partialSuccess =
    rejectedSpans > 0
      ? {
          rejectedSpans: BigInt(rejectedSpans),
          errorMessage: 'Some spans were not saved because their id or time is invalid',
        }
      : undefined
  if (format === 'json')
    return Response.json(
      partialSuccess ? { partialSuccess: { ...partialSuccess, rejectedSpans: String(rejectedSpans) } } : {},
    )
  const body = toBinary(
    ExportTraceServiceResponseSchema,
    create(ExportTraceServiceResponseSchema, { partialSuccess }),
  )
  return new Response(body, { headers: { 'content-type': 'application/x-protobuf' } })
}
