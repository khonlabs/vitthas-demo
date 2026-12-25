import { Fragment } from 'react'
import { Code } from '~/components/code-text'

/** ข้อความจาก AI ใช้ backtick กับชื่อในโค้ดเท่านั้น จึงไม่ต้องมีตัวแปลง Markdown */
export const Prose = ({ text }: { text: string }) =>
  text
    .split(/`([^`]+)`/)
    .map((part, index) =>
      index % 2 === 1 ? <Code key={index}>{part}</Code> : <Fragment key={index}>{part}</Fragment>,
    )
