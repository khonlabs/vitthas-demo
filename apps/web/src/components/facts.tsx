import type { ReactNode } from 'react'

/** ข้อเท็จจริงสำคัญไม่กี่ข้อที่ต้องเห็นก่อนรายละเอียด */
export const Facts = ({ children }: { children: ReactNode }) => (
  <dl className="grid grid-cols-2 gap-x-8 gap-y-5 lg:grid-cols-4">{children}</dl>
)

export const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="min-w-0 border-t-2 border-foreground/85 pt-2.5">
    <dt className="text-[13px] text-muted-foreground">{label}</dt>
    <dd className="mt-0.5 text-base font-semibold [&_*]:whitespace-normal">{children}</dd>
  </div>
)
