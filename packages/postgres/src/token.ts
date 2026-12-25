import { createHash, randomBytes } from 'node:crypto'

/** Only this is stored, so someone who can read the database can't use a key or a link */
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

/** 192 random bits, impossible to guess */
export const createToken = () => randomBytes(24).toString('base64url')
