import { cn } from 'cn'
import type { ReactNode } from 'react'

/** ชื่อในโค้ดที่แทรกอยู่ในประโยค */
export const Code = ({ children }: { children: ReactNode }) => (
  <code className="font-mono text-[13px] break-words text-foreground">{children}</code>
)

/** query หรือข้อความยาวจากระบบของผู้ใช้ ตัดบรรทัดให้อ่านได้ครบ */
export const CodeText = ({ children, className }: { children: string; className?: string }) => (
  <pre
    className={cn(
      'rounded-md bg-muted px-2.5 py-1.5 font-mono text-[13px] break-words whitespace-pre-wrap',
      className,
    )}
  >
    {children}
  </pre>
)
