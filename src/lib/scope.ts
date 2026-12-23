import { useSuspenseQuery } from '@tanstack/react-query'
import { rootRouteId, useNavigate, useSearch } from '@tanstack/react-router'
import type { Scope, ScopeSearch } from '~/schemas'
import { queries } from './queries'

const DEFAULT: Scope = { project: 'talad-shop', range: '6h', service: 'all' }

export const scopeOf = ({ project, range, service }: ScopeSearch): Scope => ({
  project: project ?? DEFAULT.project,
  range: range ?? DEFAULT.range,
  service: service ?? DEFAULT.service,
})

/** ค่าที่ต้องใส่ใน URL ค่าเริ่มต้นละไว้ให้ลิงก์สั้น */
export const scopeSearch = (scope: Scope): ScopeSearch => ({
  project: scope.project === DEFAULT.project ? undefined : scope.project,
  range: scope.range === DEFAULT.range ? undefined : scope.range,
  service: scope.service === DEFAULT.service ? undefined : scope.service,
})

export const useScope = () => scopeOf(useSearch({ from: rootRouteId }))

/** เปลี่ยนตัวกรองโดยอยู่หน้าเดิม พื้นที่ที่ลากเลือกและเลขหน้าเป็นของช่วงเดิม จึงล้างไปด้วย */
const RESET = { page: undefined, from: undefined, to: undefined, min: undefined, max: undefined }

export function useSetScope() {
  const navigate = useNavigate()
  return (patch: Partial<Omit<Scope, 'project'>>) =>
    navigate({
      to: '.',
      replace: true,
      resetScroll: false,
      search: (prev) => ({ ...prev, ...RESET, ...scopeSearch({ ...scopeOf(prev), ...patch }) }),
    })
}

/** ไปที่ภาพรวมของโปรเจคอื่น คงช่วงเวลาไว้แต่ล้างบริการซึ่งเป็นของโปรเจคเดิม */
export function useSwitchProject() {
  const navigate = useNavigate()
  const { range } = useScope()
  return (project: string) => navigate({ to: '/', search: scopeSearch({ project, range, service: 'all' }) })
}

export const useProjects = () => useSuspenseQuery(queries.projects()).data

/** โปรเจคที่กำลังดู root loader รับรองแล้วว่ามีอยู่จริง */
export function useProject() {
  const { project } = useScope()
  return useProjects().find((p) => p.id === project)!
}
