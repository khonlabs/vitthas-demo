import { createLink } from '@tanstack/react-router'
import { cn } from 'cn'
import { ChevronLeft } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'

/** A link inside text. It checks the types of to, params and search like a normal Link. */
export const TextLink = createLink(({ className, children, ...props }: ComponentProps<'a'>) => (
  <a
    {...props}
    className={cn(
      'font-medium text-foreground underline decoration-muted-foreground/60 underline-offset-4 transition-colors hover:decoration-current focus-visible:decoration-current',
      className,
    )}
  >
    {children}
  </a>
))

export const BackLink = createLink(({ className, children, ...props }: ComponentProps<'a'>) => (
  <a
    {...props}
    className={cn(
      'group/back -ml-1 mb-2 inline-flex items-center gap-0.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground',
      className,
    )}
  >
    <ChevronLeft className="size-4 transition-transform group-hover/back:-translate-x-0.5" aria-hidden />
    {children}
  </a>
))

type PageHeaderProps = {
  title: ReactNode
  note?: ReactNode
  /** Only for pages without the top bar. Elsewhere its breadcrumbs lead back. */
  back?: ReactNode
  actions?: ReactNode
}

export function PageHeader({ title, note, back, actions }: PageHeaderProps) {
  return (
    <header className="mb-6">
      {back}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1
            tabIndex={-1}
            className="outline-none text-2xl leading-tight font-semibold tracking-[-0.02em] break-words"
          >
            {title}
          </h1>
          {note && <div className="mt-1 max-w-[80ch] text-pretty text-muted-foreground">{note}</div>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
    </header>
  )
}

type SectionProps = Omit<ComponentProps<'section'>, 'title'> & {
  title: ReactNode
  note?: ReactNode
  actions?: ReactNode
}

export function Section({ title, note, actions, className, children, ...props }: SectionProps) {
  return (
    <section className={cn('min-w-0', className)} {...props}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <h2 className="text-base leading-snug font-semibold">{title}</h2>
          {note && <p className="max-w-[72ch] text-[13px] text-muted-foreground">{note}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  )
}

/** The surface of a single piece of content, such as a table, a chart or a detail panel. */
export function Panel({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('overflow-hidden rounded-xl border bg-card', className)} {...props} />
}

/** Rows of the same kind in one panel, with thin lines between them. */
export function List({ className, ...props }: ComponentProps<'ul'>) {
  return <ul className={cn('divide-y overflow-hidden rounded-xl border bg-card', className)} {...props} />
}
