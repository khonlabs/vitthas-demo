import { required } from '../validate.js'

export class RoomTakenError extends Error {
  override name = 'RoomTakenError'
}
export class BalanceError extends Error {
  override name = 'BalanceError'
}

type Rate = { price: number; currency: string }

const baht = (amount: number) => `฿${amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`

const RATES: Record<string, Rate> = { standard: { price: 900, currency: 'THB' } }

export function rateOf(kind: string) {
  const { price } = RATES[kind]!
  return price
}

export const quote = (kind: string, nights: number) => rateOf(kind) * nights
export const compare = (kinds: string[]) => kinds.map((kind) => rateOf(kind))

export function reserve(room: number, from: string, to: string) {
  throw new RoomTakenError(`Room ${room} is already booked from ${from} to ${to}`)
}

export function checkout(guest: string, amount: number) {
  throw new BalanceError(`Guest ${guest} has unpaid balance of ${baht(amount)}`)
}

export function move(booking: { roomId?: string; guestId?: string }) {
  const roomId = required(booking.roomId, 'roomId')
  const guestId = required(booking.guestId, 'guestId')
  return { roomId, guestId }
}

export function receipt(rate: number) {
  return { total: rate.toFixed(2) }
}

export function localTime(timeZone: string) {
  return new Intl.DateTimeFormat('th-TH', { timeZone }).format()
}

export class ConflictError extends Error {
  override name = 'ConflictError'
}

export function merge(a: string, b: string) {
  throw new ConflictError(`Reservation ${a} conflicts with ${b}`)
}

export function exportCsv() {
  throw new Error('Not implemented')
}

export function exportPdf() {
  throw new Error('Not implemented')
}
