import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

/** คัดลอกข้อความ และบอกว่าคัดลอกแล้วชั่วครู่ */
export function useCopy() {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 1600)
    } catch {
      toast.error('เบราว์เซอร์ไม่อนุญาตให้คัดลอก', { description: 'เลือกข้อความแล้วคัดลอกเองได้' })
    }
  }
  return { copied, copy }
}
