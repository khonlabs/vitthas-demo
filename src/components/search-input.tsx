import { cn } from 'cn'
import { Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { InputGroup, InputGroupAddon, InputGroupInput } from '~/components/ui/input-group'

const TYPING_MS = 250

type SearchInputProps = {
  value: string
  onChange: (value: string) => void
  label: string
  placeholder: string
  className?: string
}

/** ช่องค้นหาที่เก็บค่าไว้ใน URL พิมพ์ได้ทันทีและรอให้หยุดพิมพ์ก่อนจึงส่งค่าออกไป */
export function SearchInput({ value, onChange, label, placeholder, className }: SearchInputProps) {
  const [draft, setDraft] = useState(value)
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(typing.current), [])
  // URL เปลี่ยนจากที่อื่น เช่น ล้างตัวกรองหรือกดย้อนกลับ แต่ระหว่างพิมพ์ให้ยึดสิ่งที่พิมพ์
  useEffect(() => {
    if (typing.current === undefined) setDraft(value)
  }, [value])

  const type = (next: string) => {
    setDraft(next)
    clearTimeout(typing.current)
    typing.current = setTimeout(() => {
      typing.current = undefined
      onChange(next)
    }, TYPING_MS)
  }
  return (
    <InputGroup className={cn('h-9', className)}>
      <InputGroupAddon>
        <Search aria-hidden />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={draft}
        onChange={(e) => type(e.target.value)}
      />
    </InputGroup>
  )
}
