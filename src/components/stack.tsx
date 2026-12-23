import type { StackFrame } from '~/schemas'
import { cx } from './ui'

export function Stack({ frames }: { frames: StackFrame[] }) {
  return (
    <ol className="font-mono text-xs leading-relaxed">
      {frames.map((f, i) => (
        <li key={i} className={cx('border-line px-3 py-1.5 not-first:border-t', !f.inApp && 'text-muted')}>
          <span className={cx(f.inApp && 'font-medium')}>{f.fn}</span>
          <span className="text-muted block break-all">{f.file}:{f.line}{!f.inApp && ' (ไลบรารี)'}</span>
        </li>
      ))}
    </ol>
  )
}
