import { type QueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { queries } from './queries'
import type { Scope, ScopeSearch } from './search'

const DEFAULT = { range: '6h', service: 'all' } as const

/** The `_app` route makes sure the URL always names a project, except in an organization without any. */
export const scopeOf = ({ project = '', range, service }: ScopeSearch): Scope => ({
  project,
  range: range ?? DEFAULT.range,
  service: service ?? DEFAULT.service,
})

/** What goes in the URL. Defaults are left out to keep links short. */
export const scopeSearch = (scope: Scope): ScopeSearch => ({
  project: scope.project,
  range: scope.range === DEFAULT.range ? undefined : scope.range,
  service: scope.service === DEFAULT.service ? undefined : scope.service,
})

export const useScope = () => scopeOf(useSearch({ from: '/_app' }))

/** Changes a filter on the same page. The selected area and page number belong to the old range, so they are cleared. */
const RESET = { page: undefined, from: undefined, to: undefined, min: undefined, max: undefined }

/** The filtered route may not pass through the service just selected. */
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

/** Goes to another project's overview. Keeps the time range but clears the service, which belongs to the old project. */
export function useSwitchProject() {
  const navigate = useNavigate()
  const { range } = useScope()
  return (project: string) =>
    navigate({
      to: '/',
      search: { ...scopeSearch({ project, range, service: 'all' }), organization: undefined },
    })
}

/** The projects of every organization the user is in. */
export const useProjects = () => useSuspenseQuery(queries.projects()).data

export const useProjectsIn = (organizationId: string) =>
  useProjects().filter((project) => project.organizationId === organizationId)

/** For parts that also show in an organization without projects, such as the menu. */
export function useProjectIfAny() {
  const { project } = useScope()
  return useProjects().find((p) => p.slug === project)
}

/** The current project. The `_app` route makes sure it exists on every page that shows data. */
export const useProject = () => useProjectIfAny()!

export const useOrganizations = () => useSuspenseQuery(queries.organizations()).data

/** The organization of the current project, or the one in the URL while there is no project. */
export function useOrganization() {
  const { organization } = useSearch({ from: '/_app' })
  const id = useProjectIfAny()?.organizationId ?? organization
  return useOrganizations().find((o) => o.id === id)!
}

/** Like `useOrganization`, but for loaders. */
export async function loadOrganizationId(client: QueryClient, { project, organization }: ScopeSearch) {
  const projects = await client.ensureQueryData(queries.projects())
  return projects.find((p) => p.slug === project)?.organizationId ?? organization ?? ''
}
