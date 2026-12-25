import { useMutation } from '@tanstack/react-query'
import { cn } from 'cn'
import { Send } from 'lucide-react'
import { Button } from '~/components/ui/button'

type SendTestProps = {
  /** Missing while the entered values can't be used to send. */
  send: (() => Promise<unknown>) | undefined
  /** What to do next once it is sent, such as checking the destination. */
  sent: string
}

/**
 * Sends a sample message, so people know it arrives before something breaks.
 * Set `key` from the values used to send, so an old result does not stay after an edit.
 */
export function SendTest({ send, sent }: SendTestProps) {
  const test = useMutation({ mutationFn: send })
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
      <Button
        type="button"
        variant="outline"
        size="lg"
        focusableWhenDisabled
        disabled={!send || test.isPending}
        onClick={() => test.mutate()}
      >
        <Send aria-hidden /> {test.isPending ? 'Sending' : 'Send a test'}
      </Button>
      <p role="status" className={cn('min-w-0 text-[13px]', test.isError && 'text-destructive')}>
        {test.error?.message ?? (test.isSuccess && sent)}
      </p>
    </div>
  )
}
