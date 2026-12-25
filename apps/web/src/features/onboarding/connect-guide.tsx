import type { Adapter } from '@vitthas/semantics'
import { type ReactNode, useState } from 'react'
import { CodeBlock } from '~/components/code-block'
import { Segmented } from '~/components/segmented'
import { adapterGuide, envFile, isLocal, type Setup, STANDARD_COMMANDS } from './snippets'

type ConnectGuideProps = {
  endpoint: string
  apiKey?: string
  /** อยู่ใต้ไฟล์ .env ใช้ช่วยคนที่ไม่มี key แล้ว */
  keyHelp?: ReactNode
  children?: ReactNode
}

const SETUPS: { value: Setup; label: string }[] = [
  { value: 'elysia', label: 'Elysia' },
  { value: 'nestjs', label: 'NestJS' },
  { value: 'standard', label: 'อื่น ๆ' },
]

/** ขั้นตอนต่อแอปเข้ากับโปรเจกต์ `children` คือขั้นสุดท้ายที่ต่างกันไปตามหน้า */
export function ConnectGuide({ endpoint, apiKey, keyHelp, children }: ConnectGuideProps) {
  const [setup, setSetup] = useState<Setup>('elysia')
  return (
    <div className="space-y-8">
      <Segmented label="เฟรมเวิร์กของแอป" value={setup} options={SETUPS} onChange={setSetup} />
      <ol className="space-y-8 [counter-reset:step]">
        <Step
          title="วางค่านี้ในไฟล์ .env ของแอป"
          note={
            <>
              {apiKey && 'API key แสดงครั้งนี้ครั้งเดียว '}
              {isLocal(endpoint) && 'ถ้าแอปรันใน Docker ให้เปลี่ยน localhost เป็น host.docker.internal'}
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
      <Step title="ติดตั้ง SDK" note="ถ้าใช้ Node.js เปลี่ยนเป็น npm install แล้วเปิดแอปด้วย node --env-file=.env">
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
      title="ติดตั้ง OpenTelemetry แล้วเปิดแอป"
      note="ใช้ได้กับ Express, Koa และ hapi โดยไม่ต้องแก้โค้ด ภาษาอื่นใช้ค่าใน .env ชุดเดียวกันกับ SDK ของภาษานั้น"
    >
      <CodeBlock title="Terminal" code={STANDARD_COMMANDS} />
    </Step>
  )
}

export function Step({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 [counter-increment:step] before:flex before:size-7 before:items-center before:justify-center before:rounded-full before:bg-accent before:text-[13px] before:font-semibold before:text-primary before:content-[counter(step)]">
      <div className="min-w-0">
        <h2 className="text-[17px] leading-7 font-semibold">{title}</h2>
        {note && <p className="text-[13px] text-muted-foreground">{note}</p>}
        <div className="mt-3">{children}</div>
      </div>
    </li>
  )
}
