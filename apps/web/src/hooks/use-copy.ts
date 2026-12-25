import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

/**
 * browser ปิด Clipboard API เมื่อเปิดผ่าน HTTP ที่ไม่ใช่ localhost ซึ่งเป็นวิธีเปิดปกติในวงแลน
 * วิธีเดิมนี้ยังใช้ได้ทุก browser แม้ถูกประกาศว่าเลิกใช้แล้ว
 */
function copyWithSelection(text: string) {
  const focused = document.activeElement
  const area = document.createElement('textarea')
  area.value = text
  area.readOnly = true
  area.style.cssText = 'position:fixed;opacity:0'
  // อยู่ในกล่องโต้ตอบเดียวกัน ไม่อย่างนั้นกล่องจะดึงโฟกัสกลับก่อนคัดลอก
  const container = focused?.closest('[role="dialog"]') ?? document.body
  container.append(area)
  area.select()
  const copied = document.execCommand('copy')
  area.remove()
  if (focused instanceof HTMLElement) focused.focus()
  if (!copied) throw new Error('คัดลอกไม่สำเร็จ')
}

/** คัดลอกข้อความ และบอกว่าคัดลอกแล้วชั่วครู่ */
export function useCopy() {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = async (text: string) => {
    try {
      if (window.isSecureContext) await navigator.clipboard.writeText(text)
      else copyWithSelection(text)
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 1600)
    } catch {
      toast.error('เบราว์เซอร์ไม่อนุญาตให้คัดลอก', { description: 'เลือกข้อความแล้วคัดลอกเองได้' })
    }
  }
  return { copied, copy }
}
