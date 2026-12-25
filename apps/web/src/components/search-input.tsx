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

/** A search field kept in the URL. Typing is instant, and the value is sent once typing stops. */
export function SearchInput({ value, onChange, label, placeholder, className }: SearchInputProps) {
  const [draft, setDraft] = useState(value)
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(typing.current), [])
  // The URL can change elsewhere, such as by clearing filters or going back, but typing wins while it lasts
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
    <InputGroup className={cn('h-9 rounded-full border-transparent bg-muted', className)}>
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
