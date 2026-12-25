import { useMutation } from '@tanstack/react-query'
import type { Project } from '@vitthas/contracts'
import { toast } from 'sonner'
import { api } from '~/lib/api'

export const useDeleteProject = ({ slug, organizationId }: Project) =>
  useMutation({
    mutationFn: () => api.deleteProject(slug),
    // อยู่องค์กรเดิม และโหลดใหม่ทั้งหน้า ข้อมูลของโปรเจกต์ที่ลบจะได้ไม่ค้างอยู่ในหน่วยความจำ
    onSuccess: () => window.location.assign(`/?organization=${organizationId}`),
    onError: (error) => toast.error(error.message),
  })
