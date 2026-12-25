export class PartnerError extends Error {
  override name = 'PartnerError'
}

/** The partner service answers through a callback, so the stack has no frames of the caller */
export function syncChannel(afterMs: number) {
  return new Promise((_resolve, reject) => {
    setTimeout(() => reject(new PartnerError(`Channel sync timed out after ${afterMs}ms`)), 1)
  })
}

export async function hotel(id: number, lang: string) {
  const url = `https://api.partner.example/v2/hotels/${id}?lang=${lang}`
  throw new PartnerError(`GET ${url} returned 503`)
}

export async function slow() {
  return fetch(process.env.SLOW_URL!, { signal: AbortSignal.timeout(20) })
}

export function snapshot(hotelId: number) {
  const hotel: Record<string, unknown> = { hotelId }
  hotel.self = hotel
  return JSON.stringify(hotel)
}
