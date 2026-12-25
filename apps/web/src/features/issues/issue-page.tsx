import { useSuspenseQuery } from '@tanstack/react-query'
import { useParams } from '@tanstack/react-router'
import type { Issue } from '@vitthas/contracts'
import { ServiceTag } from '~/components/badges'
import { CodeText } from '~/components/code-text'
import { Fact, Facts } from '~/components/facts'
import { Origin } from '~/components/origin'
import { BackLink, PageHeader, Section, TextLink } from '~/components/page'
import { StatusActions, StatusBadge } from '~/components/status-actions'
import { ExplanationSection } from '~/features/explanation/explanation-section'
import { batchedQuery } from '~/lib/batched-query'
import { ago, dateTime } from '~/lib/format'
import { KINDS } from '~/lib/issue-kinds'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import { EvidenceList } from './evidence-list'
import { useIssueStatus } from './use-issue-status'

export function IssuePage() {
  const { project } = useScope()
  const { issueId } = useParams({ from: '/_app/issues/$issueId' })
  const { data: issue } = useSuspenseQuery(queries.issue(project, issueId))
  const setStatus = useIssueStatus()
  return (
    <>
      <PageHeader
        back={<BackLink to="/issues">Issues</BackLink>}
        title={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {issue.title}
            <StatusBadge status={issue.status} />
          </span>
        }
        actions={<StatusActions status={issue.status} onChange={(status) => setStatus(issue, status)} />}
      />
      <Origin issue={issue} />
      <Facts>
        <Fact label="Type">{KINDS[issue.kind].label}</Fact>
        <Fact label="Last seen">
          <span title={dateTime(issue.lastSeen)}>{ago(issue.lastSeen)}</span>
        </Fact>
        <Fact label="Service">
          <ServiceTag service={issue.service} />
        </Fact>
        <Fact label="Route">
          {issue.routeId ? (
            <TextLink to="/routes/$routeId" params={{ routeId: issue.routeId }}>
              See all requests to this route
            </TextLink>
          ) : (
            'Outside a request'
          )}
        </Fact>
      </Facts>
      <ExplanationSection issueId={issue.id} className="mt-10" />
      <div className="mt-10 grid items-start gap-x-10 gap-y-12 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Section
          title="Evidence"
          note="Measured when this was last detected. It stays here after the traces expire."
        >
          <EvidenceList evidence={issue.evidence} />
        </Section>
        <NextStep issue={issue} />
      </div>
    </>
  )
}

/** First advice for the cause that was found */
function NextStep({ issue: { kind, evidence } }: { issue: Issue }) {
  const repeated = evidence.find((item) => item.type === 'repeated_query')
  // A route that got slower because of repeated queries is fixed the same way as repeated queries
  const { advice } = KINDS[repeated ? 'repeated_query' : kind]
  if (!advice) return null
  const statement = repeated?.statement ?? ''
  const batched = batchedQuery(statement)
  return (
    <Section title="Where to start">
      <p className="text-pretty">{advice}</p>
      {/* A query that does not look up a single value has no batched form we can guess */}
      {batched !== statement && <CodeText className="mt-3">{batched}</CodeText>}
    </Section>
  )
}
