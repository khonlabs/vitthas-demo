import { type LucideIcon, Monitor, Moon, Sun } from 'lucide-react'
import type { Theme } from '~/stores/ui'

export const THEMES: { value: Theme; label: string; Icon: LucideIcon }[] = [
  { value: 'dark', label: 'Dark', Icon: Moon },
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'system', label: 'System', Icon: Monitor },
]
