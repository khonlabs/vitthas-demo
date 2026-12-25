import { useQuery } from '@tanstack/react-query'
import { CircleCheck } from 'lucide-react'
import { IssueList } from '~/components/issue-list'
import { Section, TextLink } from '~/components/page'
import { EmptyState, SectionError } from '~/components/states'
import { Skeleton } from '~/components/ui/skeleton'
import { count } from '~/lib/format'
import { queries } from '~/lib/queries'
import type { Scope } from '~/lib/search'

const SHOWN = 5

export function OpenIssues({ scope }: { scope: Scope }) {
  const issues = useQuery({ ...queries.issues(scope.project, scope.service), throwOnError: false })
  const open = issues.data?.filter((issue) => issue.status === 'open')
  return (
    <Section
      className="mt-10"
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
        <IssueList issues={open.slice(0, SHOWN)} />
      )}
    </Section>
  )
}
