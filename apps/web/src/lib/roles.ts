import type { OrganizationRole } from '@vitthas/contracts'

/** Roles in an organization. `can` continues the sentence "… can". */
export const ROLES: Record<OrganizationRole, { label: string; can: string }> = {
  member: { label: 'Member', can: 'view and edit every project' },
  owner: { label: 'Owner', can: 'also manage people and the organization' },
}
