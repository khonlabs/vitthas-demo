import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api } from './api'

export const useSignOut = (next = '/login') =>
  useMutation({
    mutationFn: api.signOut,
    // โหลดใหม่ทั้งหน้า ข้อมูลของบัญชีเดิมจะได้ไม่ค้างอยู่ในหน่วยความจำ
    onSuccess: () => window.location.assign(next),
    onError: (error) => toast.error(error.message),
  })
