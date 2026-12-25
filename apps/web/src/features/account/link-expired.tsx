import type { ErrorComponentProps } from '@tanstack/react-router'
import { Link2Off } from 'lucide-react'
import { TextLink } from '~/components/page'
import { EmptyState, PageError } from '~/components/states'
import { isExpired } from '~/lib/api-error'

/** ลิงก์เชิญหรือลิงก์ตั้งรหัสผ่านที่ใช้ไม่ได้แล้ว ลองใหม่ไม่ช่วย จึงบอกทางไปต่อแทน */
export function LinkExpired(props: ErrorComponentProps) {
  if (!isExpired(props.error)) return <PageError {...props} />
  return (
    <EmptyState
      icon={Link2Off}
      title={<h1>ลิงก์นี้ใช้ไม่ได้แล้ว</h1>}
      action={<TextLink to="/login">ไปหน้าเข้าสู่ระบบ</TextLink>}
    >
      {props.error.message}
    </EmptyState>
  )
}
