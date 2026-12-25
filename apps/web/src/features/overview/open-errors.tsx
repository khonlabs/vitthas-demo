import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { CircleCheck } from 'lucide-react'
import { ToneBadge } from '~/components/badges'
import { Section, TextLink } from '~/components/page'
import { EmptyState, SectionError } from '~/components/states'
import { Skeleton } from '~/components/ui/skeleton'
import { ago, int } from '~/lib/format'
import { queries } from '~/lib/queries'
import type { Scope } from '~/lib/search'

export function OpenErrors({ scope }: { scope: Scope }) {
  const errors = useQuery({ ...queries.errors(scope.project, scope.service), throwOnError: false })
  const open = errors.data?.filter((e) => e.status === 'open')
  return (
    <Section
      title="ข้อผิดพลาดที่ยังไม่แก้"
      note="นับย้อนหลัง 24 ชั่วโมง"
      actions={<TextLink to="/errors">ดูทั้งหมด</TextLink>}
    >
      {errors.isError ? (
        <SectionError query={errors} />
      ) : !open ? (
        <Skeleton className="h-40 rounded-xl" />
      ) : open.length === 0 ? (
        <EmptyState icon={CircleCheck} title="ไม่มีข้อผิดพลาดค้างอยู่" />
      ) : (
        <ul className="divide-y border-y">
          {open.slice(0, 5).map((e) => (
            <li key={e.fingerprint} className="relative py-3 transition-colors hover:bg-muted/60">
              <div className="flex items-center gap-2">
                <Link
                  to="/errors/$fingerprint"
                  params={{ fingerprint: e.fingerprint }}
                  className="row-link truncate font-medium"
                >
                  {e.type}
                </Link>
                {e.suspectDeploy && <ToneBadge tone="critical">ใหม่หลัง {e.suspectDeploy.version}</ToneBadge>}
                <span className="ml-auto shrink-0 font-medium tabular-nums">{int(e.count)} ครั้ง</span>
              </div>
              <div className="flex gap-4 text-[13px] text-muted-foreground">
                <span className="min-w-0 flex-1 truncate font-mono">{e.message}</span>
                <span className="shrink-0">{ago(e.lastSeen)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}
