import { cn } from 'cn'
import { CopyButton } from '~/components/copy-button'

const TOKEN = /((?:^|\s)#.*$)|('[^'\n]*'|"[^"\n]*")/gm

/** แยกข้อความในเครื่องหมายคำพูดและความคิดเห็นออกจากโค้ด พอให้กวาดตาหาค่าที่ต้องแก้ได้ */
function tokens(code: string) {
  const out: { text: string; kind?: 'comment' | 'string' }[] = []
  let end = 0
  for (const match of code.matchAll(TOKEN)) {
    out.push({ text: code.slice(end, match.index) })
    out.push({ text: match[0], kind: match[1] ? 'comment' : 'string' })
    end = match.index + match[0].length
  }
  out.push({ text: code.slice(end) })
  return out
}

export function CodeBlock({ title, code }: { title: string; code: string }) {
  return (
    <figure className="overflow-hidden rounded-xl border">
      <figcaption className="flex items-center justify-between gap-3 border-b bg-muted py-1.5 pr-1.5 pl-4 font-mono text-[13px]">
        <span className="truncate">{title}</span>
        <CopyButton text={code} variant="ghost" />
      </figcaption>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: โค้ดยาวต้องเลื่อนด้วยคีย์บอร์ดได้ */}
      <pre tabIndex={0} className="overflow-x-auto p-4 font-mono text-[13px] leading-relaxed [tab-size:2]">
        {tokens(code).map((t, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: ลำดับในโค้ดคงที่
            key={i}
            className={cn(
              t.kind === 'string' && 'text-primary',
              t.kind === 'comment' && 'text-muted-foreground',
            )}
          >
            {t.text}
          </span>
        ))}
      </pre>
    </figure>
  )
}
