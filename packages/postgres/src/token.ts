import { createHash, randomBytes } from 'node:crypto'

/** ฐานข้อมูลเก็บเฉพาะค่านี้ ผู้ที่อ่านฐานข้อมูลได้จึงเอา key หรือลิงก์ไปใช้ไม่ได้ */
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

/** สุ่ม 192 bit ไล่เดาไม่ได้ */
export const createToken = () => randomBytes(24).toString('base64url')
