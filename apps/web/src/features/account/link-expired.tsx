import { notFound } from '@tanstack/react-router'
import { Link2Off } from 'lucide-react'
import { TextLink } from '~/components/page'
import { EmptyState } from '~/components/states'
import { isExpired } from '~/lib/api-error'

/** ใช้ใน loader ลิงก์ที่หมดอายุเป็นเรื่องปกติ หน้าเว็บจึงตอบ 404 แทน 500 ซึ่งแปลว่าระบบพัง */
export const notFoundWhenExpired = (error: unknown): never => {
  throw isExpired(error) ? notFound() : error
}

/** ลิงก์เชิญหรือลิงก์ตั้งรหัสผ่านที่ใช้ไม่ได้แล้ว ลองใหม่ไม่ช่วย จึงบอกทางไปต่อแทน */
export const LinkExpired = () => (
  <EmptyState
    icon={Link2Off}
    title={<h1>ลิงก์นี้ใช้ไม่ได้แล้ว</h1>}
    action={<TextLink to="/login">ไปหน้าเข้าสู่ระบบ</TextLink>}
  >
    ลิงก์นี้หมดอายุหรือถูกใช้ไปแล้ว ขอลิงก์ใหม่จากคนที่ส่งให้
  </EmptyState>
)
