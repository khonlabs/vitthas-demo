import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'

/** เข้าสู่ระบบสำเร็จแล้วไปต่อ ล้างทุกอย่างที่โหลดไว้ก่อนหน้าเพราะอาจเป็นของบัญชีอื่นหรือของคนที่ยังไม่เข้าระบบ */
export function useSignedIn() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  return async (href: string) => {
    queryClient.clear()
    await navigate({ href })
  }
}
