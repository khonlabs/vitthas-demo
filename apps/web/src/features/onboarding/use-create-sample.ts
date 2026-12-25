import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api } from '~/lib/api'

/** สร้างข้อมูลตัวอย่างแทนชุดเดิมถ้ามี แล้วพาไปหน้ารอ */
export const useCreateSample = () =>
  useMutation({
    mutationFn: api.createSample,
    // โหลดใหม่ทั้งหน้า ชุดใหม่ใช้ที่อยู่เดียวกับชุดเดิม ข้อมูลเก่าจะได้ไม่ค้างอยู่ในหน่วยความจำ
    onSuccess: ({ slug }) => window.location.assign(`/projects/${slug}/preparing`),
    onError: (error) => toast.error(error.message),
  })
