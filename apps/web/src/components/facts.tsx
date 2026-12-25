import type { ReactNode } from 'react'

/** The few key facts to see before the details, in one card. It fits its place, which can be a narrow side panel. */
export const Facts = ({ children }: { children: ReactNode }) => (
  <div className="@container">
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border @3xl:grid-cols-4">
      {children}
    </dl>
  </div>
)

type FactProps = { label: string; children: ReactNode }

export const Fact = ({ label, children }: FactProps) => (
  <div className="min-w-0 bg-card p-4">
    <dt className="text-[13px] text-muted-foreground">{label}</dt>
    <dd className="mt-0.5 text-base font-semibold [&_*]:whitespace-normal">{children}</dd>
  </div>
)
