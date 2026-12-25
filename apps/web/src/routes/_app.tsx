import { createFileRoute, Outlet, redirect, retainSearchParams, useMatches } from '@tanstack/react-router'
import { AppSidebar } from '~/components/shell/app-sidebar'
import { BottomBar } from '~/components/shell/bottom-bar'
import { CommandMenu } from '~/components/shell/command-menu'
import { Topbar } from '~/components/shell/topbar'
import { useShownProject } from '~/components/shell/use-nav'
import { SidebarInset, SidebarProvider } from '~/components/ui/sidebar'
import { FirstTracePage } from '~/features/onboarding/first-trace-page'
import { SampleBanner } from '~/features/onboarding/sample-banner'
import { queries } from '~/lib/queries'
import { scopeOf } from '~/lib/scope'
import { ScopeSearchSchema } from '~/lib/search'
import { requireUser } from '~/lib/session'
import { useUi } from '~/stores/ui'

declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    /** Pages that open even before the project has received a trace. */
    worksWithoutData?: boolean
  }
}

/** Organization pages open even without a project, so people can be invited first. */
const OPENS_WITHOUT_PROJECT = /^\/(projects|settings(?!\/project))(\/|$)/

/** Every page that needs a sign-in, whether it shows one project's data or manages its organization. */
export const Route = createFileRoute('/_app')({
  validateSearch: ScopeSearchSchema,
  // Filters follow along to every page without links having to pass them
  search: { middlewares: [retainSearchParams(['project', 'organization', 'range', 'service'])] },
  // Done in beforeLoad, because child loaders must not fetch before the project is known
  beforeLoad: async ({ context, search, location }) => {
    await requireUser({ context, location })
    const { queryClient } = context
    const wanted = scopeOf(search)
    const [organizations, projects] = await Promise.all([
      queryClient.ensureQueryData(queries.organizations()),
      queryClient.ensureQueryData(queries.projects()),
    ])
    const project = projects.find((p) => p.slug === wanted.project)
    if (project) {
      if (project.sample === 'preparing')
        throw redirect({ to: '/projects/$project/preparing', params: { project: project.slug } })
      if (wanted.service !== 'all' && !project.services.some((s) => s.id === wanted.service))
        throw redirect({ to: '/', search: { project: project.slug, service: undefined } })
      return
    }

    // Open on real work first. The sample data is only for trying things out.
    const firstIn = (organizationId?: string) => {
      const candidates = projects.filter((p) => !organizationId || p.organizationId === organizationId)
      return candidates.find((p) => !p.sample) ?? candidates[0]
    }
    const chosen = organizations.find((o) => o.id === search.organization)
    const first = firstIn(chosen?.id)
    if (first)
      // A link without a project stays on its page. An old link to a deleted project goes to the overview.
      throw wanted.project
        ? redirect({ to: '/', search: { project: first.slug, service: undefined, organization: undefined } })
        : redirect({
            to: location.pathname,
            search: { ...location.search, project: first.slug, organization: undefined },
            replace: true,
          })

    const organization = chosen ?? organizations[0]
    if (!organization) throw redirect({ to: '/organizations/new' })
    const opens = OPENS_WITHOUT_PROJECT.test(location.pathname)
    if (!opens || wanted.project || search.organization !== organization.id)
      throw redirect({
        to: opens ? location.pathname : '/projects',
        search: { organization: organization.id, project: undefined, service: undefined },
        replace: true,
      })
  },
  component: AppShell,
})

function AppShell() {
  const sidebarOpen = useUi((s) => s.sidebarOpen)
  const setSidebarOpen = useUi((s) => s.setSidebarOpen)
  const project = useShownProject()
  const worksWithoutData = useMatches({
    select: (matches) => matches.at(-1)?.staticData.worksWithoutData ?? false,
  })
  const waiting = project?.services.length === 0 && !worksWithoutData
  return (
    <SidebarProvider open={sidebarOpen} onOpenChange={setSidebarOpen}>
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <AppSidebar />
      <SidebarInset className="min-w-0">
        <Topbar />
        <div
          id="main"
          className="page-surface mx-auto w-full max-w-[1440px] flex-1 px-4 pt-6 pb-28 sm:px-6 lg:pb-16"
        >
          {project?.sample && <SampleBanner project={project} />}
          {waiting ? <FirstTracePage /> : <Outlet />}
        </div>
      </SidebarInset>
      <BottomBar />
      <CommandMenu />
    </SidebarProvider>
  )
}
