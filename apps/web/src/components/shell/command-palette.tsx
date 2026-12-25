import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useCommandState } from 'cmdk'
import { Boxes, Bug, CornerDownLeft, Hash, Rocket, Route as RouteIcon } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { RouteName } from '~/components/badges'
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from '~/components/ui/command'
import { Kbd } from '~/components/ui/kbd'
import { time } from '~/lib/format'
import { KINDS } from '~/lib/issue-kinds'
import { queries } from '~/lib/queries'
import { useOrganizations, useProjectIfAny, useProjects, useSwitchProject } from '~/lib/scope'
import { useUi } from '~/stores/ui'
import { navFor } from './nav'
import { THEMES } from './theme-menu'

const TRACE_ID = /^[0-9a-f]{32}$/i

/** Every typed word must really appear. Fuzzy matching mixes up similar paths. */
const matches = (value: string, search: string) => {
  const text = value.toLowerCase()
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word))
    ? 1
    : 0
}

type CommandPaletteProps = { open: boolean; onOpenChange: (open: boolean) => void }

export default function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Search"
      description="Search pages, routes, issues, errors and deploys, or paste a trace ID"
      className="top-[18%] sm:max-w-xl"
    >
      <Palette close={() => onOpenChange(false)} />
    </CommandDialog>
  )
}

const Aside = ({ children }: { children: ReactNode }) => (
  <CommandShortcut className="truncate text-[13px] tracking-normal tabular-nums">{children}</CommandShortcut>
)

function MatchCount() {
  const count = useCommandState((state) => state.filtered.count)
  return (
    <p role="status" className="sr-only">
      {count === 1 ? '1 result' : `${count} results`}
    </p>
  )
}

function Palette({ close }: { close: () => void }) {
  const [query, setQuery] = useState('')
  const navigate = useNavigate()
  const project = useProjectIfAny()
  const projects = useProjects()
  const organizations = useOrganizations()
  const switchProject = useSwitchProject()
  const slug = project?.slug ?? ''
  const options = { enabled: project !== undefined, throwOnError: false }
  const issues = useQuery({ ...queries.issues(slug), ...options })
  const errors = useQuery({ ...queries.errors(slug), ...options })
  const deploys = useQuery({ ...queries.deploys(slug), ...options })
  const setTheme = useUi((s) => s.setTheme)
  const run = (action: () => void) => () => {
    close()
    action()
  }
  const id = query.trim()
  return (
    <Command loop filter={matches}>
      <CommandInput value={query} onValueChange={setQuery} placeholder="Search or paste a trace ID" />
      <CommandList className="max-h-[min(26rem,55vh)]">
        {id.length > 1 ? (
          <CommandGroup heading="Requests" forceMount>
            {TRACE_ID.test(id) ? (
              <CommandItem
                forceMount
                value={`trace ${id}`}
                onSelect={run(() =>
                  navigate({ to: '/traces/$traceId', params: { traceId: id.toLowerCase() } }),
                )}
              >
                <Hash aria-hidden /> Open trace <span className="truncate font-mono text-[13px]">{id}</span>
              </CommandItem>
            ) : (
              <CommandItem
                forceMount
                value={`search ${id}`}
                onSelect={run(() => navigate({ to: '/requests', search: { q: id } }))}
              >
                <CornerDownLeft aria-hidden /> Find requests with “{id}”
              </CommandItem>
            )}
          </CommandGroup>
        ) : (
          <CommandEmpty>Nothing matches “{query}”</CommandEmpty>
        )}
        <CommandGroup heading="Go to">
          {navFor(project).map(({ to, label, Icon }) => (
            <CommandItem key={to} value={`${label} ${to}`} onSelect={run(() => navigate({ to }))}>
              <Icon aria-hidden /> {label}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Routes">
          {project?.routes.map((r) => (
            <CommandItem
              key={r.id}
              value={`${r.method} ${r.path} ${r.service}`}
              onSelect={run(() => navigate({ to: '/routes/$routeId', params: { routeId: r.id } }))}
            >
              <RouteIcon aria-hidden /> <RouteName method={r.method} path={r.path} />
              <Aside>{r.service}</Aside>
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Open issues">
          {issues.data
            // Errors have their own group below
            ?.filter(({ kind, status }) => kind !== 'error' && status === 'open')
            .map(({ id, kind, title }) => {
              const { label, Icon } = KINDS[kind]
              return (
                <CommandItem
                  key={id}
                  value={`${title} ${label} ${id}`}
                  onSelect={run(() => navigate({ to: '/issues/$issueId', params: { issueId: id } }))}
                >
                  <Icon aria-hidden /> <span className="truncate">{title}</span>
                </CommandItem>
              )
            })}
        </CommandGroup>
        <CommandGroup heading="Errors">
          {errors.data?.map((e) => (
            <CommandItem
              key={e.fingerprint}
              value={`${e.type} ${e.message} ${e.fingerprint}`}
              onSelect={run(() =>
                navigate({ to: '/errors/$fingerprint', params: { fingerprint: e.fingerprint } }),
              )}
            >
              <Bug aria-hidden /> <span className="shrink-0">{e.type}</span>
              <span className="truncate font-mono text-[13px] text-muted-foreground">{e.message}</span>
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Deploys">
          {deploys.data?.map(({ deploy: d }) => (
            <CommandItem
              key={d.id}
              value={[d.service, d.version, d.commit, d.message].filter(Boolean).join(' ')}
              onSelect={run(() => navigate({ to: '/deploys/$deployId', params: { deployId: d.id } }))}
            >
              <Rocket aria-hidden /> {d.service} {d.version}
              <Aside>{time(d.ts)}</Aside>
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Switch project">
          {projects
            .filter((p) => p.slug !== slug)
            .map((p) => (
              <CommandItem
                key={p.slug}
                value={`${p.name} ${p.slug} ${organizations.find((o) => o.id === p.organizationId)?.name}`}
                onSelect={run(() => switchProject(p.slug))}
              >
                <Boxes aria-hidden /> {p.name}
                <Aside>{organizations.find((o) => o.id === p.organizationId)?.name}</Aside>
              </CommandItem>
            ))}
        </CommandGroup>
        <CommandGroup heading="Theme">
          {THEMES.map(({ value, label, Icon }) => (
            <CommandItem key={value} value={`theme ${label} ${value}`} onSelect={run(() => setTheme(value))}>
              <Icon aria-hidden /> {label} theme
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
      {id && <MatchCount />}
      <div className="flex items-center gap-4 border-t px-3 py-2 text-[13px] text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> Move
        </span>
        <span className="flex items-center gap-1.5">
          <Kbd>↵</Kbd> Open
        </span>
        <span className="flex items-center gap-1.5">
          <Kbd>esc</Kbd> Close
        </span>
      </div>
    </Command>
  )
}
