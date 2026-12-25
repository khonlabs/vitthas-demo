import type { ReactNode } from 'react'
import { CopyButton } from '~/components/copy-button'

type OneTimeLinkProps = {
  title: ReactNode
  /** ที่อยู่ในเว็บนี้ เช่น `/invite/abc` */
  path: string
}

/** ลิงก์ที่แสดงครั้งเดียวให้ผู้ใช้คัดลอกไปส่งเอง */
export function OneTimeLink({ title, path }: OneTimeLinkProps) {
  const url = new URL(path, window.location.origin)
  const onlyHere = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
  return (
    <div role="status" className="rounded-xl border border-primary bg-accent/40 p-4">
      <p className="font-medium">{title}</p>
      <div className="mt-2 flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate font-mono text-[13px]">{url.href}</code>
        <CopyButton text={url.href} />
      </div>
      {onlyHere && (
        <p className="mt-2 text-[13px] text-warn-ink">
          ลิงก์นี้เปิดได้เฉพาะเครื่องนี้ ก่อนส่งให้คนอื่น เปลี่ยน {url.hostname} เป็น IP หรือชื่อของเครื่องที่ติดตั้ง
        </p>
      )}
    </div>
  )
}
