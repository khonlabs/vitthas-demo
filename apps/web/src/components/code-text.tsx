import { cn } from 'cn'
import type { ReactNode } from 'react'

/** A name from the code inside a sentence. */
export const Code = ({ children }: { children: ReactNode }) => (
  <code className="font-mono text-[13px] break-words text-foreground">{children}</code>
)

/** A query or a long message from the user's system, wrapped so all of it can be read. */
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
