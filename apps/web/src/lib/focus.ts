export const pageHeading = () => document.querySelector<HTMLElement>('#main h1')

/** Gives focus a place when the clicked button disappears or the page changes. Otherwise keyboard users start Tab over. */
export const focusHeading = () => pageHeading()?.focus({ preventScroll: true })

/** A row that changed status leaves the list, so focus moves to its neighbor. */
export function focusNeighbour(button: HTMLElement) {
  const row = button.closest('li')
  const next = row?.nextElementSibling ?? row?.previousElementSibling
  const link = next?.querySelector('a')
  if (link) link.focus()
  else focusHeading()
}
