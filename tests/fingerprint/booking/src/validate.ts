import { z } from 'zod'

const BookingSchema = z.object({
  roomId: z.string(),
  guests: z.array(z.object({ name: z.string(), age: z.number() })),
})

export const parseBooking = (body: unknown) => BookingSchema.parse(body)

export class RequiredError extends Error {
  override name = 'RequiredError'
}

export function required<T>(value: T | undefined, field: string): T {
  if (value === undefined) throw new RequiredError(`${field} is required`)
  return value
}
