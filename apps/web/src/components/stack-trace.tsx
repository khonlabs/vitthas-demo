import type { StackFrame } from '@vitthas/contracts'
import { cn } from 'cn'

/** App frames stand out and library frames fade. */
export function StackTrace({ frames, className }: { frames: StackFrame[]; className?: string }) {
  return (
    <ol className={cn('divide-y font-mono text-[13px] leading-relaxed', className)}>
      {frames.map((f) => (
        <li key={`${f.file}:${f.line}`} className={cn('px-4 py-2', !f.inApp && 'text-muted-foreground')}>
          <span className={cn(f.inApp && 'font-medium')}>{f.fn}</span>
          <span className="block [overflow-wrap:anywhere] text-muted-foreground">
            {f.file}:{f.line}
            {!f.inApp && <span className="whitespace-nowrap"> (library)</span>}
          </span>
        </li>
      ))}
    </ol>
  )
}
