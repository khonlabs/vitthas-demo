import type { Deploy, Span, TraceSummary } from '@vitthas/contracts'
import { CircleAlert, type LucideIcon, Repeat2, Rocket, Timer } from 'lucide-react'
import type { ReactNode } from 'react'
import { Code, CodeText } from '~/components/code-text'
import { TextLink } from '~/components/page'
import { Button } from '~/components/ui/button'
import { batchedQuery } from '~/lib/batched-query'
import { dateTime, ms, percent } from '~/lib/format'
import { type NPlusOne, withoutAdapter } from '~/lib/span-tree'

type FindingsProps = {
  trace: TraceSummary
  thrower?: Span
  nPlusOne: NPlusOne | null
  bottleneck: Span | null
  deploy: Deploy | null
  /** Without the adapter only the symptom is known, not the layer or the name of the step in the code. */
  plain: boolean
  onInspect: (id: string) => void
}

/** What is wrong with this request, said up front so people don't have to hunt for it. */
export function Findings({ trace, thrower, nPlusOne, bottleneck, deploy, plain, onInspect }: FindingsProps) {
  const hidden = plain && bottleneck !== null && !withoutAdapter([bottleneck]).length
  const ranIn = nPlusOne?.job ? 'job' : 'request'
  if (!thrower && !nPlusOne && !bottleneck && !deploy) return null
  return (
    <ul className="mb-8 grid gap-3 lg:auto-cols-fr lg:grid-flow-col">
      {thrower?.error && (
        <Finding icon={CircleAlert} tone="text-critical-ink bg-critical-soft" title={thrower.error.type}>
          <p>
            {plain ? (
              "Without the adapter you can't tell which step it came from."
            ) : (
              <>
                Thrown in <Code>{thrower.name}</Code>, in the {thrower.layer} layer
              </>
            )}
          </p>
          <Actions>
            {!plain && (
              <Button variant="outline" size="sm" onClick={() => onInspect(thrower.id)}>
                Show where it was thrown
              </Button>
            )}
            <TextLink to="/errors/$fingerprint" params={{ fingerprint: thrower.error.fingerprint }}>
              Open the error
            </TextLink>
          </Actions>
        </Finding>
      )}
      {nPlusOne && (
        <Finding
          icon={Repeat2}
          tone="text-warn-ink bg-warn-soft"
          title={`N+1: the same query ran ${nPlusOne.spans.length} times`}
        >
          <p>
            {plain ? `This ${ranIn}` : <Code>{nPlusOne.caller.name}</Code>} spent {ms(nPlusOne.total)} on this
            query, {percent(nPlusOne.total / (nPlusOne.job ?? trace).duration)} of the {ranIn}.{' '}
            {plain ? "Without the adapter you can't tell which code ran it." : 'Try fetching it all at once:'}
          </p>
          <CodeText className="mt-2">
            {plain ? nPlusOne.statement : batchedQuery(nPlusOne.statement)}
          </CodeText>
          <Actions>
            <Button variant="outline" size="sm" onClick={() => onInspect(nPlusOne.key)}>
              Show the repeated query
            </Button>
          </Actions>
        </Finding>
      )}
      {bottleneck && (
        <Finding
          icon={Timer}
          tone="text-warn-ink bg-warn-soft"
          title={`One step takes ${percent(bottleneck.self / trace.duration)} of the time`}
        >
          {hidden ? (
            <p>Without the adapter you can't see which step.</p>
          ) : (
            <>
              <p>
                <Code>{bottleneck.name}</Code> in {bottleneck.service}
                {!plain && `, in the ${bottleneck.layer} layer,`} took {ms(bottleneck.self)}
              </p>
              <Actions>
                <Button variant="outline" size="sm" onClick={() => onInspect(bottleneck.id)}>
                  Show this step
                </Button>
              </Actions>
            </>
          )}
        </Finding>
      )}
      {deploy && (
        <Finding
          icon={Rocket}
          tone="bg-muted text-foreground"
          title={`Ran on ${deploy.service} ${deploy.version}`}
        >
          <p>
            Deployed on {dateTime(deploy.ts)}
            {deploy.author && ` by ${deploy.author}`} {deploy.message && <Code>{deploy.message}</Code>}
          </p>
          <Actions>
            <TextLink to="/deploys/$deployId" params={{ deployId: deploy.id }}>
              Compare before and after
            </TextLink>
          </Actions>
        </Finding>
      )}
    </ul>
  )
}

type FindingProps = { icon: LucideIcon; tone: string; title: string; children: ReactNode }

function Finding({ icon: Icon, tone, title, children }: FindingProps) {
  return (
    <li className="flex min-w-0 gap-3 rounded-xl border bg-card p-4">
      <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${tone}`}>
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="leading-6 font-semibold">{title}</h2>
        <div className="text-muted-foreground">{children}</div>
      </div>
    </li>
  )
}

const Actions = ({ children }: { children: ReactNode }) => (
  <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">{children}</div>
)
