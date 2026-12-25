import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api } from '~/lib/api'

export const useDeleteProject = (project: string) =>
  useMutation({
    mutationFn: () => api.deleteProject(project),
    // โหลดใหม่ทั้งหน้า ข้อมูลของโปรเจกต์ที่ลบจะได้ไม่ค้างอยู่ในหน่วยความจำ
    onSuccess: () => window.location.assign('/'),
    onError: (error) => toast.error(error.message),
  })
