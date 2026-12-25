import type { Issue } from '@vitthas/contracts'
import { Ago } from '~/components/ago'
import { IssueLink, KindIcon } from '~/components/issue-link'
import { List } from '~/components/page'
import { KINDS } from '~/lib/issue-kinds'

/** A short list of issues that leads to each one. The issues page has the full list with actions. */
export const IssueList = ({ issues }: { issues: Issue[] }) => (
  <List>
    {issues.map((issue) => (
      <li
        key={issue.id}
        className="relative flex items-start gap-3 px-4 py-3 transition-colors hover:bg-muted"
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
  </List>
)
