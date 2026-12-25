import { useSuspenseQuery } from '@tanstack/react-query'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { queries } from './queries'
import type { Scope, ScopeSearch } from './search'

const DEFAULT = { range: '6h', service: 'all' } as const

/** route `_app` รับรองแล้วว่า URL ระบุโปรเจกต์เสมอ */
export const scopeOf = ({ project = '', range, service }: ScopeSearch): Scope => ({
  project,
  range: range ?? DEFAULT.range,
  service: service ?? DEFAULT.service,
})

/** ค่าที่ต้องใส่ใน URL ค่าเริ่มต้นละไว้ให้ลิงก์สั้น */
export const scopeSearch = (scope: Scope): ScopeSearch => ({
  project: scope.project,
  range: scope.range === DEFAULT.range ? undefined : scope.range,
  service: scope.service === DEFAULT.service ? undefined : scope.service,
})

export const useScope = () => scopeOf(useSearch({ from: '/_app' }))

/** เปลี่ยนตัวกรองโดยอยู่หน้าเดิม พื้นที่ที่ลากเลือกและเลขหน้าเป็นของช่วงเดิม จึงล้างไปด้วย */
const RESET = { page: undefined, from: undefined, to: undefined, min: undefined, max: undefined }

/** route ที่กรองอยู่อาจไม่ผ่านบริการที่เพิ่งเลือก */
const resetFor = (patch: Partial<Scope>) =>
  patch.service && patch.service !== DEFAULT.service ? { ...RESET, route: undefined } : RESET

export function useSetScope() {
  const navigate = useNavigate()
  return (patch: Partial<Omit<Scope, 'project'>>) =>
    navigate({
      to: '.',
      replace: true,
      resetScroll: false,
      search: (prev) => ({ ...prev, ...resetFor(patch), ...scopeSearch({ ...scopeOf(prev), ...patch }) }),
    })
}

/** ไปที่ภาพรวมของโปรเจกต์อื่น คงช่วงเวลาไว้แต่ล้างบริการซึ่งเป็นของโปรเจกต์เดิม */
export function useSwitchProject() {
  const navigate = useNavigate()
  const { range } = useScope()
  return (project: string) => navigate({ to: '/', search: scopeSearch({ project, range, service: 'all' }) })
}

export const useProjects = () => useSuspenseQuery(queries.projects()).data

/** โปรเจกต์ที่กำลังดู route `_app` รับรองแล้วว่ามีอยู่จริง */
export function useProject() {
  const { project } = useScope()
  return useProjects().find((p) => p.slug === project)!
}
