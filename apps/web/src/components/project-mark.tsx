import { cn } from 'cn'

type ProjectMarkProps = { name: string; className?: string }

export const ProjectMark = ({ name, className }: ProjectMarkProps) => (
  <span
    aria-hidden
    className={cn(
      'grid size-7 shrink-0 place-items-center rounded-md bg-primary text-[13px] font-semibold text-primary-foreground',
      className,
    )}
  >
    {name[0]}
  </span>
)
