import type { OrganizationRole } from '@vitthas/contracts'

/** บทบาทในองค์กร */
export const ROLES: Record<OrganizationRole, { label: string; can: string }> = {
  member: { label: 'สมาชิก', can: 'ดูและแก้ทุกโปรเจกต์ในองค์กร' },
  owner: { label: 'เจ้าของ', can: 'จัดการสมาชิกและองค์กรได้ด้วย' },
}
