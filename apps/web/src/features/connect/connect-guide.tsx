import { type Adapter, ADAPTERS, FRAMEWORKS } from '@vitthas/semantics'
import { type ReactNode, useState } from 'react'
import { CodeBlock } from '~/components/code-block'
import { Segmented } from '~/components/segmented'
import { adapterGuide, envFile, isLocal, type Setup, STANDARD_COMMANDS } from './snippets'

type ConnectGuideProps = {
  endpoint: string
  apiKey?: string
  /** Shown under the .env file, to help people who no longer have their key. */
  keyHelp?: ReactNode
  children?: ReactNode
}

const SETUPS: { value: Setup; label: string }[] = [
  ...ADAPTERS.map((value) => ({ value, label: FRAMEWORKS[value].label })),
  { value: 'standard', label: 'Other' },
]

/** The steps to connect an app to a project. `children` is the last step, which differs per page. */
export function ConnectGuide({ endpoint, apiKey, keyHelp, children }: ConnectGuideProps) {
  const [setup, setSetup] = useState<Setup>('elysia')
  return (
    <div className="space-y-8">
      <Segmented label="Your app's framework" value={setup} options={SETUPS} onChange={setSetup} />
      <ol className="space-y-8 [counter-reset:step]">
        <Step
          title="Add this to your app's .env file"
          note={
            <>
              {apiKey && 'The API key is only shown this once. '}
              {isLocal(endpoint) &&
                'If your app runs in Docker, use host.docker.internal instead of localhost.'}
            </>
          }
        >
          <CodeBlock title=".env" code={envFile(setup, { endpoint, apiKey })} />
          {keyHelp}
        </Step>
        {setup === 'standard' ? <StandardSteps /> : <AdapterSteps adapter={setup} endpoint={endpoint} />}
        {children}
      </ol>
    </div>
  )
}

function AdapterSteps({ adapter, endpoint }: { adapter: Adapter; endpoint: string }) {
  const { install, title, note, file, code } = adapterGuide(adapter, endpoint)
  return (
    <>
      <Step
        title="Install the SDK"
        note="On Node.js, use npm install and start your app with node --env-file=.env."
      >
        <CodeBlock title="Terminal" code={install} />
      </Step>
      <Step title={title} note={note}>
        <CodeBlock title={file} code={code} />
      </Step>
    </>
  )
}

function StandardSteps() {
  return (
    <Step
      title="Install OpenTelemetry and start your app"
      note="Works with Express, Koa and hapi without code changes. For other languages, use the same .env values with that language's SDK."
    >
      <CodeBlock title="Terminal" code={STANDARD_COMMANDS} />
    </Step>
  )
}

export function Step({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 [counter-increment:step] before:flex before:size-7 before:items-center before:justify-center before:rounded-full before:bg-accent before:text-[13px] before:font-semibold before:text-primary before:content-[counter(step)]">
      <div className="min-w-0">
        <h2 className="text-base leading-7 font-semibold">{title}</h2>
        {note && <p className="text-[13px] text-muted-foreground">{note}</p>}
        <div className="mt-3">{children}</div>
      </div>
    </li>
  )
}
