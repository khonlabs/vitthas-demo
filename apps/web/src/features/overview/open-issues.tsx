import { useQuery } from '@tanstack/react-query'
import { CircleCheck } from 'lucide-react'
import { Ago } from '~/components/ago'
import { Section, TextLink } from '~/components/page'
import { EmptyState, SectionError } from '~/components/states'
import { Skeleton } from '~/components/ui/skeleton'
import { IssueLink, KindIcon } from '~/features/issues/issue-link'
import { count } from '~/lib/format'
import { KINDS } from '~/lib/issue-kinds'
import { queries } from '~/lib/queries'
import type { Scope } from '~/lib/search'

const SHOWN = 5

export function OpenIssues({ scope }: { scope: Scope }) {
  const issues = useQuery({ ...queries.issues(scope.project, scope.service), throwOnError: false })
  const open = issues.data?.filter((issue) => issue.status === 'open')
  return (
    <Section
      title={open?.length ? count(open.length, 'open issue') : 'Open issues'}
      actions={<TextLink to="/issues">View all</TextLink>}
    >
      {issues.isError ? (
        <SectionError query={issues} />
      ) : !open ? (
        <Skeleton className="h-40 rounded-xl" />
      ) : open.length === 0 ? (
        <EmptyState icon={CircleCheck} title="No open issues" />
      ) : (
        <ul className="divide-y border-y">
          {open.slice(0, SHOWN).map((issue) => (
            <li
              key={issue.id}
              className="relative flex items-start gap-3 px-1 py-3 transition-colors hover:bg-muted/60"
            >
              <KindIcon kind={issue.kind} />
              <div className="min-w-0 flex-1">
                <IssueLink issue={issue} className="line-clamp-2 font-medium break-words" />
                <p className="text-[13px] text-muted-foreground">
                  {KINDS[issue.kind].label} in {issue.service}, last seen <Ago ts={issue.lastSeen} />
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}
