import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

/**
 * Browsers turn off the Clipboard API over HTTP on anything but localhost, which is the usual way to open this on a local network.
 * This older way still works in every browser, even though it is marked as deprecated.
 */
function copyWithSelection(text: string) {
  const focused = document.activeElement
  const area = document.createElement('textarea')
  area.value = text
  area.readOnly = true
  area.style.cssText = 'position:fixed;opacity:0'
  // Stay inside the same dialog. Otherwise the dialog takes focus back before the copy.
  const container = focused?.closest('[role="dialog"]') ?? document.body
  container.append(area)
  area.select()
  const copied = document.execCommand('copy')
  area.remove()
  if (focused instanceof HTMLElement) focused.focus()
  if (!copied) throw new Error('Copy failed')
}

/** Copies text and says so for a moment. */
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
      toast.error('Your browser blocked copying', { description: 'Select the text and copy it yourself.' })
    }
  }
  return { copied, copy }
}
