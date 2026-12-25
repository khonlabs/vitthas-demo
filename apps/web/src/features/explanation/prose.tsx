import { Fragment } from 'react'
import { Code } from '~/components/code-text'

/** AI text uses backticks for names in code and nothing else, so no Markdown parser is needed */
export const Prose = ({ text }: { text: string }) =>
  text
    .split(/`([^`]+)`/)
    .map((part, index) =>
      index % 2 === 1 ? <Code key={index}>{part}</Code> : <Fragment key={index}>{part}</Fragment>,
    )
