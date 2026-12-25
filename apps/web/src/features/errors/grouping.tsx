import type { ErrorDetail } from '@vitthas/contracts'
import { messageParts } from '@vitthas/core/message'
import { Fragment } from 'react'
import { Section } from '~/components/page'
import { int } from '~/lib/format'

/** Explains why different messages are the same error, so people can check the grouping themselves. */
export function Grouping({ group, grouping, rawMessages }: ErrorDetail) {
  const { type, message, place, route } = grouping
  const varies = rawMessages.length > 1 || messageParts(group.message).some((part) => part.kind)
  return (
    <Section
      title={
        group.count > 1 ? `Why these ${int(group.count)} are the same error` : 'How this error is grouped'
      }
      note={
        message === null
          ? 'The message changes with the input, so only the type and the place it was thrown count.'
          : varies
            ? 'The highlighted parts can differ each time, so they are left out of the grouping.'
            : 'The message is the same every time.'
      }
    >
      {varies && (
        <ul className="divide-y rounded-t-xl border border-b-0">
          {rawMessages.map((text) => (
            <li key={text} className="px-4 py-2.5 font-mono text-[13px] break-words">
              {message === null ? text : <Message text={text} />}
            </li>
          ))}
        </ul>
      )}
      <dl className="grid gap-2 rounded-xl border bg-muted p-4 text-[13px] [ul+&]:rounded-t-none">
        <Key label="Service">{group.service}</Key>
        <Key label="Type">{type}</Key>
        {message !== null && <Key label="Message">{message}</Key>}
        {place.length > 0 && (
          <Key label="App code">
            {place.map((name) => (
              <span key={name} className="block">
                {name}
              </span>
            ))}
          </Key>
        )}
        {route && <Key label="Route">{route}</Key>}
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
