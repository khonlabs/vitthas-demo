import type { ReactNode } from 'react'
import { CodeBlock } from '~/components/code-block'
import { ConnectGuide, Step } from '~/features/connect/connect-guide'
import { isLocal, testCommand } from '~/features/connect/snippets'
import { TrySample } from '~/features/projects/try-sample'
import { FirstTrace } from './first-trace'

type FirstConnectionProps = {
  organizationId: string
  project: string
  endpoint: string
  apiKey?: string
  keyHelp?: ReactNode
}

/** Connects a project's first app, from pasting .env to seeing a trace. */
export function FirstConnection(props: FirstConnectionProps) {
  const { organizationId, project, endpoint, apiKey, keyHelp } = props
  return (
    <>
      <ConnectGuide endpoint={endpoint} apiKey={apiKey} keyHelp={keyHelp}>
        <Step title="Call your app's API once">
          <FirstTrace project={project} />
          <Troubleshooting endpoint={endpoint} apiKey={apiKey} />
        </Step>
      </ConnectGuide>
      <TrySample organizationId={organizationId} />
    </>
  )
}

function Troubleshooting({ endpoint, apiKey }: Pick<FirstConnectionProps, 'endpoint' | 'apiKey'>) {
  return (
    <details className="mt-3 text-[13px]">
      <summary className="w-fit cursor-pointer font-medium underline decoration-muted-foreground/60 underline-offset-4 hover:decoration-current">
        I called it, but no trace arrived
      </summary>
      <ol className="mt-3 list-decimal space-y-3 pl-5">
        <li>
          Restart your app after changing .env, then call the API again. A trace takes a few seconds to
          arrive.
        </li>
        <li>
          Check your app's log. Lines that start with <code className="font-mono">[vitthas]</code> say why
          sending failed.
        </li>
        <li className="space-y-2">
          <p>Run this command from the same place your app runs, to see if it can reach Vitthas.</p>
          <CodeBlock title="Test the connection" code={testCommand({ endpoint, apiKey })} />
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            <li>200 means the address and the key are right. Go back to steps 1 and 2.</li>
            <li>401 means the key is wrong. Copy the whole .env again.</li>
            <li>
              No connection at all means your app can't reach this address.
              {isLocal(endpoint) && " Apps in Docker or on another machine can't use localhost."}
            </li>
          </ul>
        </li>
      </ol>
    </details>
  )
}
