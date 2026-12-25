type ProjectMarkProps = { name: string; className: string }

export const ProjectMark = ({ name, className }: ProjectMarkProps) => (
  <span
    aria-hidden
    className={`grid size-8 shrink-0 place-items-center rounded-md text-[15px] font-semibold ${className}`}
  >
    {name[0]}
  </span>
)
