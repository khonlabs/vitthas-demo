import { Link } from '@tanstack/react-router'
import type { Issue } from '@vitthas/contracts'
import { cn } from 'cn'
import { KINDS } from '~/lib/issue-kinds'

/** ชื่อปัญหาที่กดได้ทั้งแถว ข้อผิดพลาดมีหน้าของตัวเองที่เห็น stack trace จึงพาไปที่นั่นเลย */
export function IssueLink({ issue, className }: { issue: Issue; className?: string }) {
  const style = cn('row-link', className)
  return issue.kind === 'error' ? (
    <Link to="/errors/$fingerprint" params={{ fingerprint: issue.fingerprint }} className={style}>
      {issue.title}
    </Link>
  ) : (
    <Link to="/issues/$issueId" params={{ issueId: issue.id }} className={style}>
      {issue.title}
    </Link>
  )
}

export function KindIcon({ kind }: { kind: Issue['kind'] }) {
  const { Icon } = KINDS[kind]
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
      <Icon className="size-4" aria-hidden />
    </span>
  )
}
