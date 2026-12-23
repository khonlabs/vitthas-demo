import type { StackFrame } from '~/schemas'
import { cx } from './common'

export function Stack({ frames }: { frames: StackFrame[] }) {
  return (
    <ol className="font-mono text-xs leading-relaxed">
      {frames.map((f, i) => (
        <li key={i} className={cx('border-border px-3 py-1.5 not-first:border-t', !f.inApp && 'text-muted-foreground')}>
          <span className={cx(f.inApp && 'font-medium')}>{f.fn}</span>
          <span className="text-muted-foreground block break-all">{f.file}:{f.line}{!f.inApp && ' (ไลบรารี)'}</span>
        </li>
      ))}
    </ol>
  )
}
