import type { UserRole } from '@vitthas/contracts'

export const ROLES: Record<UserRole, { label: string; can: string }> = {
  member: { label: 'สมาชิก', can: 'ดูและแก้ทุกโปรเจกต์' },
  owner: { label: 'เจ้าของ', can: 'จัดการสมาชิกและตั้งค่าระบบได้ด้วย' },
}
