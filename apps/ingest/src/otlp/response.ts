import { create, toBinary } from '@bufbuild/protobuf'
import { ExportTraceServiceResponseSchema } from './gen/opentelemetry/proto/collector/trace/v1/trace_service_pb'

export type OtlpFormat = 'protobuf' | 'json'

/** ExportTraceServiceResponse ที่ว่างคือรับครบ SDK ส่วนใหญ่แสดง errorMessage ใน log ของแอปผู้ใช้ */
export function exportResponse(format: OtlpFormat, rejectedSpans: number) {
  const partialSuccess =
    rejectedSpans > 0
      ? { rejectedSpans: BigInt(rejectedSpans), errorMessage: 'บาง span มี id หรือเวลาไม่ถูกต้อง จึงไม่ถูกบันทึก' }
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
