import type { OrganizationRole } from '@vitthas/contracts'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select'
import { ROLES } from '~/lib/roles'

type RoleSelectProps = {
  label: string
  value: OrganizationRole
  onChange: (role: OrganizationRole) => void
  disabled?: boolean
  className?: string
}

export function RoleSelect({ label, value, onChange, disabled, className = 'h-9!' }: RoleSelectProps) {
  return (
    <Select
      value={value}
      onValueChange={(role) => role && role !== value && onChange(role)}
      disabled={disabled}
    >
      <SelectTrigger aria-label={label} className={className}>
        <SelectValue>{ROLES[value].label}</SelectValue>
      </SelectTrigger>
      <SelectContent align="end" alignItemWithTrigger={false} className="w-max min-w-64">
        {(Object.keys(ROLES) as OrganizationRole[]).map((role) => (
          <SelectItem key={role} value={role} className="py-2">
            <span className="grid leading-snug">
              {ROLES[role].label}
              <span className="text-[13px] text-muted-foreground">{ROLES[role].can}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
