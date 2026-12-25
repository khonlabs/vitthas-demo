import { lazy, Suspense, useEffect, useState } from 'react'
import { useUi } from '~/stores/ui'

const load = () => import('./command-palette')
const CommandPalette = lazy(load)

/** The ⌘K shortcut. The search window loads separately, once the first page is ready. */
export function CommandMenu() {
  const open = useUi((s) => s.commandOpen)
  const setOpen = useUi((s) => s.setCommandOpen)
  const [opened, setOpened] = useState(false)
  if (open && !opened) setOpened(true)

  useEffect(() => {
    void load()
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'k' || !(e.metaKey || e.ctrlKey)) return
      e.preventDefault()
      setOpen(!useUi.getState().commandOpen)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setOpen])

  if (!opened) return null
  return (
    <Suspense>
      <CommandPalette open={open} onOpenChange={setOpen} />
    </Suspense>
  )
}
