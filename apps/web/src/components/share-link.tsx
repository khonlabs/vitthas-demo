import { type ComponentProps, type ReactNode, useSyncExternalStore } from 'react'
import { CopyButton } from '~/components/copy-button'

const LOCAL_HOSTS = ['localhost', '127.0.0.1']
const unchanging = () => () => {}

/** ที่อยู่ที่เปิดหน้านี้อยู่ รู้หลังหน้าโหลดใน browser แล้วเท่านั้น */
const useOrigin = () =>
  useSyncExternalStore(
    unchanging,
    () => window.location.origin,
    () => null,
  )

/** ลิงก์ที่มี localhost เปิดจากเครื่องอื่นไม่ได้ ต้องบอกก่อนส่งให้คนอื่น */
export function LocalLinkWarning() {
  const origin = useOrigin()
  const host = origin && new URL(origin).hostname
  if (!host || !LOCAL_HOSTS.includes(host)) return null
  return (
    <p className="mt-2 text-[13px] text-warn-ink">
      ลิงก์จะเปิดได้เฉพาะเครื่องนี้ เพราะคุณเปิดหน้านี้ผ่าน {host} ให้เปิด Vitthas ด้วย IP หรือชื่อของเครื่องที่ติดตั้งก่อนคัดลอก
    </p>
  )
}

type CopyLinkProps = Omit<ComponentProps<typeof CopyButton>, 'text'> & {
  /** ที่อยู่ในเว็บนี้ เช่น `/invite/abc` */
  path: string
}

/** คัดลอกลิงก์เต็มของหน้าในเว็บนี้ไปส่งให้คนอื่น */
export const CopyLink = ({ path, ...props }: CopyLinkProps) => (
  <CopyButton text={new URL(path, useOrigin() ?? 'http://localhost').href} {...props} />
)

type OneTimeLinkProps = { title: ReactNode; path: string }

/** ลิงก์ที่แสดงครั้งเดียวให้ผู้ใช้คัดลอกไปส่งเอง */
export const OneTimeLink = ({ title, path }: OneTimeLinkProps) => (
  <div role="status" className="rounded-xl border border-primary bg-accent/40 p-4">
    <p className="font-medium">{title}</p>
    <div className="mt-2 flex items-center gap-2">
      <code className="min-w-0 flex-1 truncate font-mono text-[13px]">
        {useOrigin()}
        {path}
      </code>
      <CopyLink path={path} />
    </div>
    <LocalLinkWarning />
  </div>
)
