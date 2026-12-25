import type { ReactNode } from 'react'
import { CodeBlock } from '~/components/code-block'
import { envFile, NODE_COMMANDS } from './snippets'

type ConnectGuideProps = { endpoint: string; apiKey?: string; children?: ReactNode }

/** ขั้นตอนต่อแอปเข้ากับโปรเจกต์ `children` คือขั้นสุดท้ายที่ต่างกันไปตามหน้า */
export function ConnectGuide({ endpoint, apiKey, children }: ConnectGuideProps) {
  const local = /\/\/(localhost|127\.0\.0\.1)[:/]/.test(`${endpoint}/`)
  return (
    <ol className="space-y-8 [counter-reset:step]">
      <Step
        title="วางค่านี้ในไฟล์ .env ของแอป"
        note={
          <>
            {apiKey && 'API key แสดงครั้งนี้ครั้งเดียว '}
            {local && 'ถ้าแอปรันใน Docker ให้เปลี่ยน localhost เป็น host.docker.internal'}
          </>
        }
      >
        <CodeBlock title=".env" code={envFile({ endpoint, apiKey })} />
      </Step>
      <Step
        title="ติดตั้ง OpenTelemetry แล้วเปิดแอป"
        note="ตัวอย่างนี้เป็นของ Node.js ภาษาอื่นใช้ค่าใน .env ชุดเดียวกันกับ SDK ของภาษานั้น"
      >
        <CodeBlock title="Terminal" code={NODE_COMMANDS} />
      </Step>
      {children}
    </ol>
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
