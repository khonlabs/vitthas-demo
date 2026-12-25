import type { Project } from '@vitthas/contracts'
import { frameworkLabel } from '@vitthas/semantics'

/** เฟรมเวิร์กที่โปรเจกต์ใช้ ไม่ซ้ำกัน */
export const frameworksOf = (project: Project) =>
  [...new Set(project.services.map((s) => frameworkLabel(s.framework)))].join(', ')
