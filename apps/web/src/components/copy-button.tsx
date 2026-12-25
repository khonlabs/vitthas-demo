import { Check, Copy } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { Button } from '~/components/ui/button'
import { useCopy } from '~/hooks/use-copy'

type CopyButtonProps = Omit<ComponentProps<typeof Button>, 'onClick'> & {
  text: string
  /** The text on the button. */
  label?: string
  children?: ReactNode
}

export function CopyButton({ text, label = 'Copy', children, ...props }: CopyButtonProps) {
  const { copied, copy } = useCopy()
  return (
    <Button variant="outline" onClick={() => copy(text)} {...props}>
      {copied ? <Check className="animate-in text-good-ink zoom-in-50" aria-hidden /> : <Copy aria-hidden />}
      {children}
      <span aria-live="polite">{copied ? 'Copied' : label}</span>
    </Button>
  )
}
