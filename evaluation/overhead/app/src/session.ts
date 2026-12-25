import { createHmac, timingSafeEqual } from 'node:crypto'

const SECRET = 'overhead-evaluation'
const sign = (payload: string) => createHmac('sha256', SECRET).update(payload).digest()

/** Checks a token signature the way JWT HS256 does, which is normal work for an auth step. */
export function isSignedIn(authorization: string | null | undefined) {
  const [payload, signature] = authorization?.replace('Bearer ', '').split('.') ?? []
  if (!payload || !signature) return false
  const [expected, given] = [sign(payload), Buffer.from(signature, 'base64url')]
  return expected.length === given.length && timingSafeEqual(expected, given)
}
