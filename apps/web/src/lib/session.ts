import { useSuspenseQuery } from '@tanstack/react-query'
import { queries } from './queries'

/** ผู้ใช้ที่เข้าสู่ระบบอยู่ route `_app` รับรองแล้วว่ามีเสมอ */
export const useCurrentUser = () => useSuspenseQuery(queries.session()).data.user!
