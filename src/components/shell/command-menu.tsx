import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Boxes, Bug, CornerDownLeft, Hash, Rocket, Route as RouteIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { RouteName } from '~/components/badges'
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '~/components/ui/command'
import { Kbd } from '~/components/ui/kbd'
import { time } from '~/lib/format'
import { frameworksOf } from '~/lib/frameworks'
import { queries } from '~/lib/queries'
import { useProject, useProjects, useSwitchProject } from '~/lib/scope'
import { useUi } from '~/stores/ui'
import { NAV } from './nav'
import { THEMES } from './theme-menu'

const TRACE_ID = /^[0-9a-f]{32}$/i

export function CommandMenu() {
  const open = useUi((s) => s.commandOpen)
  const setOpen = useUi((s) => s.setCommandOpen)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'k' || !(e.metaKey || e.ctrlKey)) return
      e.preventDefault()
      setOpen(!useUi.getState().commandOpen)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setOpen])

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title="ค้นหา"
      description="ค้นหาหน้า route ข้อผิดพลาด deploy หรือวาง trace ID"
      className="top-[18%] sm:max-w-xl"
    >
      <Palette close={() => setOpen(false)} />
    </CommandDialog>
  )
}

function Palette({ close }: { close: () => void }) {
  const [query, setQuery] = useState('')
  const navigate = useNavigate()
  const project = useProject()
  const projects = useProjects()
  const switchProject = useSwitchProject()
  const errors = useQuery(queries.errors(project.id))
  const deploys = useQuery(queries.deploys(project.id))
  const setTheme = useUi((s) => s.setTheme)
  const run = (action: () => void) => () => {
    close()
    action()
  }
  const id = query.trim()
  return (
    <Command loop>
      <CommandInput value={query} onValueChange={setQuery} placeholder="ค้นหา หรือวาง trace ID" />
      <CommandList className="max-h-[min(26rem,55vh)]">
        <CommandEmpty>ไม่พบสิ่งที่ตรงกับ “{query}”</CommandEmpty>
        {id.length > 1 && (
          <CommandGroup heading="คำขอ" forceMount>
            {TRACE_ID.test(id) ? (
              <CommandItem
                forceMount
                value={`trace ${id}`}
                onSelect={run(() =>
                  navigate({ to: '/traces/$traceId', params: { traceId: id.toLowerCase() } }),
                )}
              >
                <Hash aria-hidden /> เปิด trace <span className="truncate font-mono text-[13px]">{id}</span>
              </CommandItem>
            ) : (
              <CommandItem
                forceMount
                value={`search ${id}`}
                onSelect={run(() => navigate({ to: '/requests', search: { q: id } }))}
              >
                <CornerDownLeft aria-hidden /> ค้นคำขอที่มี “{id}”
              </CommandItem>
            )}
          </CommandGroup>
        )}
        <CommandGroup heading="ไปที่หน้า">
          {NAV.map(({ to, label, Icon }) => (
            <CommandItem key={to} value={`${label} ${to}`} onSelect={run(() => navigate({ to }))}>
              <Icon aria-hidden /> {label}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Routes">
          {project.routes.map((r) => (
            <CommandItem
              key={r.id}
              value={`${r.method} ${r.path} ${r.service}`}
              onSelect={run(() => navigate({ to: '/routes/$routeId', params: { routeId: r.id } }))}
            >
              <RouteIcon aria-hidden /> <RouteName method={r.method} path={r.path} />
              <span className="ml-auto text-[13px] text-muted-foreground">{r.service}</span>
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="ข้อผิดพลาด">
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
        <CommandGroup heading="Deploy">
          {deploys.data?.map(({ deploy: d }) => (
            <CommandItem
              key={d.id}
              value={`${d.service} ${d.version} ${d.commit} ${d.message}`}
              onSelect={run(() => navigate({ to: '/deploys/$deployId', params: { deployId: d.id } }))}
            >
              <Rocket aria-hidden /> {d.service} {d.version}
              <span className="ml-auto text-[13px] text-muted-foreground tabular-nums">{time(d.ts)} น.</span>
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="สลับโปรเจค">
          {projects
            .filter((p) => p.id !== project.id)
            .map((p) => (
              <CommandItem key={p.id} value={`${p.name} ${p.id}`} onSelect={run(() => switchProject(p.id))}>
                <Boxes aria-hidden /> {p.name}
                <span className="ml-auto truncate text-[13px] text-muted-foreground">{frameworksOf(p)}</span>
              </CommandItem>
            ))}
        </CommandGroup>
        <CommandGroup heading="ธีม">
          {THEMES.map(({ value, label, Icon }) => (
            <CommandItem
              key={value}
              value={`ธีม ${label} theme ${value}`}
              onSelect={run(() => setTheme(value))}
            >
              <Icon aria-hidden /> ใช้ธีม{label}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
      <div className="flex items-center gap-4 border-t px-3 py-2 text-[13px] text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> เลื่อน
        </span>
        <span className="flex items-center gap-1.5">
          <Kbd>↵</Kbd> เปิด
        </span>
        <span className="flex items-center gap-1.5">
          <Kbd>esc</Kbd> ปิด
        </span>
      </div>
    </Command>
  )
}
