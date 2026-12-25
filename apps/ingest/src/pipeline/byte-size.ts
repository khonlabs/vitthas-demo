/**
 * Roughly how much memory the data uses, in bytes.
 *
 * Spans can differ in size a thousandfold depending on attributes and stack traces, so counting spans alone cannot limit memory.
 */
export function approximateBytes(value: unknown): number {
  if (typeof value === 'string') return 32 + value.length
  if (typeof value !== 'object' || value === null) return 8
  let bytes = 64
  for (const item of Object.values(value)) bytes += 8 + approximateBytes(item)
  return bytes
}
