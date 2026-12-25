import { messageParts } from '@vitthas/core/message'
import { Fragment } from 'react'
import { Section } from '~/components/page'
import { int } from '~/lib/format'

type GroupingProps = { count: number; messages: string[]; input: string[] }

/** อธิบายว่าทำไมหลายข้อความจึงเป็นปัญหาเดียวกัน ให้ผู้ใช้ตรวจการจัดกลุ่มเองได้ */
export function Grouping({ count, messages, input }: GroupingProps) {
  const [type, message, ...frames] = input
  const varies = messages.some((m) => messageParts(m).some((part) => part.kind))
  return (
    <Section
      title={count > 1 ? `ทำไม ${int(count)} ครั้งนี้เป็นปัญหาเดียวกัน` : 'ใช้อะไรจัดกลุ่ม'}
      note={
        varies ? 'ส่วนที่เน้นไว้เป็นค่าที่ต่างกันได้ในแต่ละครั้ง จึงไม่นำมาใช้จัดกลุ่ม' : 'ข้อความเหมือนกันทุกครั้ง และเกิดจากโค้ดจุดเดียวกัน'
      }
    >
      {varies && (
        <ul className="divide-y rounded-t-xl border border-b-0">
          {messages.map((m) => (
            <li key={m} className="px-4 py-2.5 font-mono text-[13px] break-words">
              <Message text={m} />
            </li>
          ))}
        </ul>
      )}
      <dl className="grid gap-2 rounded-xl border bg-muted p-4 text-[13px] [ul+&]:rounded-t-none">
        <Key label="ชนิด">{type}</Key>
        <Key label="ข้อความ">{message}</Key>
        <Key label="โค้ดของแอป">
          {frames.map((f) => (
            <span key={f} className="block">
              {f}
            </span>
          ))}
        </Key>
      </dl>
    </Section>
  )
}

const Message = ({ text }: { text: string }) =>
  messageParts(text).map((part, i) =>
    part.kind ? (
      <mark key={i} className="rounded bg-warn-soft px-0.5 text-warn-ink">
        {part.text}
      </mark>
    ) : (
      <Fragment key={i}>{part.text}</Fragment>
    ),
  )

const Key = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="grid gap-x-4 sm:grid-cols-[6rem_minmax(0,1fr)]">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="font-mono break-words">{children}</dd>
  </div>
)
