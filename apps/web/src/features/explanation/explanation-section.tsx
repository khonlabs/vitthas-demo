import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Cited, ExplanationState, IssueExplanation } from '@vitthas/contracts'
import { LoaderCircle, RotateCcw, Sparkles, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { Panel, Section, TextLink } from '~/components/page'
import { SectionError } from '~/components/states'
import { Button } from '~/components/ui/button'
import { AI_PROVIDERS } from '~/lib/ai-providers'
import { api } from '~/lib/api'
import { MIN } from '~/lib/duration'
import { ago, dateTime } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import { useCurrentUser } from '~/lib/session'
import { Citations } from './citations'
import { Prose } from './prose'

type Attempt = NonNullable<ExplanationState['attempt']>
type Ai = NonNullable<ExplanationState['ai']>

/** The cause that the AI concluded from the evidence. The same on the issue page and the error page. */
export function ExplanationSection({ issueId, className }: { issueId: string; className?: string }) {
  const { project } = useScope()
  const query = useQuery(queries.explanation(project, issueId))
  const client = useQueryClient()
  const request = useMutation({
    mutationFn: () => api.requestExplanation(project, issueId),
    onSuccess: (state) => client.setQueryData(queries.explanation(project, issueId).queryKey, state),
    onError: (error) => toast.error(error.message),
  })
  if (query.isPending) return null
  if (query.isError && !query.data)
    return (
      <Section title="AI explanation" className={className}>
        <SectionError query={query} />
      </Section>
    )

  const { ai, explanation, attempt } = query.data
  if (!ai && !explanation) return <NotConnected className={className} />
  const waiting = attempt?.status === 'pending'
  const ask = (label: string, primary = false) =>
    ai && (
      <Button
        variant={primary ? 'default' : 'outline'}
        size="lg"
        focusableWhenDisabled
        disabled={request.isPending || waiting}
        onClick={() => request.mutate()}
      >
        {primary ? <Sparkles aria-hidden /> : <RotateCcw aria-hidden />} {label}
      </Button>
    )

  return (
    <Section title="AI explanation" className={className} actions={explanation && ask('Explain again')}>
      <Panel>
        <div role="status">
          {attempt?.status === 'pending' && <Waiting attempt={attempt} now={query.dataUpdatedAt} />}
          {attempt?.status === 'failed' && (
            <Notice>
              Couldn't explain this issue. {attempt.error} {!explanation && ask('Try again')}
            </Notice>
          )}
          {explanation?.outdated && !attempt && (
            <Notice>There is new evidence since this explanation. Explain again to include it.</Notice>
          )}
        </div>
        {explanation && <Explained {...explanation} />}
        {!explanation && !attempt && ai && <Offer ai={ai}>{ask('Explain this issue', true)}</Offer>}
      </Panel>
    </Section>
  )
}

/** Everything else works without it, so only tell people who can set it up */
function NotConnected({ className }: { className?: string }) {
  if (!useCurrentUser().isAdmin) return null
  return (
    <p className={className}>
      <span className="text-muted-foreground">AI can summarize the cause from the evidence.</span>{' '}
      <TextLink to="/settings/ai">Connect AI</TextLink>
    </p>
  )
}

const Offer = ({ ai: { provider, model }, children }: { ai: Ai; children: ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 p-5">
    <div className="max-w-[60ch] min-w-0">
      <p>Get the likely cause from the measured evidence. Every statement links to the evidence behind it.</p>
      <p className="mt-1 text-[13px] text-muted-foreground">
        Sends only this issue's evidence to {AI_PROVIDERS[provider].recipient} ({model}). Values in queries,
        and emails, IPs and long numbers in error messages, are removed first.
      </p>
    </div>
    {children}
  </div>
)

function Waiting({ attempt, now }: { attempt: Attempt; now: number }) {
  const isSlow = now - attempt.createdAt > 2 * MIN
  return (
    <div className="flex items-start gap-3 p-5 not-last:border-b">
      <LoaderCircle className="mt-1 size-4 shrink-0 animate-spin text-primary" aria-hidden />
      <div>
        <p>{attempt.model} is reading the evidence</p>
        <p className="text-[13px] text-muted-foreground">
          {isSlow
            ? 'This is taking longer than usual. A self-hosted model without a GPU can need several minutes. Otherwise, check that the worker is running.'
            : 'You can leave this page. The explanation will be here when you come back.'}
        </p>
      </div>
    </div>
  )
}

const Notice = ({ children }: { children: ReactNode }) => (
  <div className="flex items-center gap-3 bg-warn-soft px-5 py-3 text-warn-ink">
    <TriangleAlert className="size-4 shrink-0" aria-hidden />
    <div className="flex min-w-0 grow flex-wrap items-center justify-between gap-3">{children}</div>
  </div>
)

function Explained({ content, evidence, model, createdAt }: IssueExplanation) {
  const { summary, claims, nextSteps, unknowns } = content
  const list = (items: Cited[]) => (
    <ul className="space-y-3">
      {items.map((item) => (
        <li key={item.text}>
          <Prose text={item.text} />
          <Citations ids={item.evidence} evidence={evidence} />
        </li>
      ))}
    </ul>
  )
  return (
    <div className="p-5">
      <p className="max-w-[72ch] text-[17px] leading-relaxed font-medium text-pretty">
        <Prose text={summary.text} />
        <Citations ids={summary.evidence} evidence={evidence} />
      </p>
      <div className="mt-6 grid gap-x-10 gap-y-6 lg:grid-cols-2">
        <Part title="Why it happens">{list(claims)}</Part>
        <div className="space-y-6">
          {nextSteps.length > 0 && <Part title="What to do next">{list(nextSteps)}</Part>}
          {unknowns.length > 0 && (
            <Part title="What the evidence can't tell">
              <ul className="space-y-2 text-muted-foreground">
                {unknowns.map((text) => (
                  <li key={text}>
                    <Prose text={text} />
                  </li>
                ))}
              </ul>
            </Part>
          )}
        </div>
      </div>
      <p className="mt-6 border-t pt-3 text-[13px] text-muted-foreground">
        Explained by {model} <span title={dateTime(createdAt)}>{ago(createdAt)}</span>. Numbers and names were
        checked against the evidence, but the conclusion can still be wrong. Open the evidence before you
        change anything.
      </p>
    </div>
  )
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="min-w-0">
    <h3 className="mb-2 font-semibold">{title}</h3>
    {children}
  </div>
)
