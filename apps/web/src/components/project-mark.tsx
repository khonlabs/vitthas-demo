type ProjectMarkProps = { name: string; className: string }

export const ProjectMark = ({ name, className }: ProjectMarkProps) => (
  <span
    aria-hidden
    className={`grid size-10 shrink-0 place-items-center rounded-xl text-base font-bold ${className}`}
  >
    {name[0]}
  </span>
)
