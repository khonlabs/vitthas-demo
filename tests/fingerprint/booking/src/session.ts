import { Redis } from 'ioredis'
import jwt from 'jsonwebtoken'

const redis = new Redis(process.env.CLOSED_URL!.replace('http', 'redis'), {
  lazyConnect: true,
  maxRetriesPerRequest: 0,
  retryStrategy: () => null,
})
redis.on('error', () => {})

export class SessionExpiredError extends Error {
  override name = 'SessionExpiredError'
}

export const verifyToken = (token: string) => jwt.verify(token, 'booking-secret')

export async function cachedSession(key: string) {
  return redis.get(`session:${key}`)
}

export function touchSession(id: string) {
  throw new SessionExpiredError(`Session ${id} expired`)
}
