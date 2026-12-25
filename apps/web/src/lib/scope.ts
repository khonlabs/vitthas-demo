import { type QueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { queries } from './queries'
import type { Scope, ScopeSearch } from './search'

const DEFAULT = { range: '6h', service: 'all' } as const

/** route `_app` รับรองแล้วว่า URL ระบุโปรเจกต์เสมอ ยกเว้นในองค์กรที่ยังไม่มีโปรเจกต์ */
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
  return (project: string) =>
    navigate({
      to: '/',
      search: { ...scopeSearch({ project, range, service: 'all' }), organization: undefined },
    })
}

/** โปรเจกต์ของทุกองค์กรที่ผู้ใช้อยู่ */
export const useProjects = () => useSuspenseQuery(queries.projects()).data

export const useProjectsIn = (organizationId: string) =>
  useProjects().filter((project) => project.organizationId === organizationId)

/** ใช้ในส่วนที่แสดงแม้องค์กรยังไม่มีโปรเจกต์ เช่น เมนู */
export function useProjectIfAny() {
  const { project } = useScope()
  return useProjects().find((p) => p.slug === project)
}

/** โปรเจกต์ที่กำลังดู route `_app` รับรองแล้วว่ามีอยู่จริงในทุกหน้าที่แสดงข้อมูล */
export const useProject = () => useProjectIfAny()!

export const useOrganizations = () => useSuspenseQuery(queries.organizations()).data

/** องค์กรของโปรเจกต์ที่กำลังดู หรือองค์กรใน URL เมื่อยังไม่มีโปรเจกต์ */
export function useOrganization() {
  const { organization } = useSearch({ from: '/_app' })
  const id = useProjectIfAny()?.organizationId ?? organization
  return useOrganizations().find((o) => o.id === id)!
}

/** เหมือน `useOrganization` แต่ใช้ใน loader */
export async function loadOrganizationId(client: QueryClient, { project, organization }: ScopeSearch) {
  const projects = await client.ensureQueryData(queries.projects())
  return projects.find((p) => p.slug === project)?.organizationId ?? organization ?? ''
}
