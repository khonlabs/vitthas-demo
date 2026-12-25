export const pageHeading = () => document.querySelector<HTMLElement>('#main h1')

/** ให้โฟกัสมีที่อยู่เมื่อปุ่มที่กดหายไปหรือเปลี่ยนหน้า ไม่อย่างนั้นคนใช้คีย์บอร์ดต้องเริ่ม Tab ใหม่ */
export const focusHeading = () => pageHeading()?.focus({ preventScroll: true })

/** แถวที่เพิ่งเปลี่ยนสถานะจะหายไปจากรายการ จึงย้ายโฟกัสไปแถวข้างเคียง */
export function focusNeighbour(button: HTMLElement) {
  const row = button.closest('li')
  const next = row?.nextElementSibling ?? row?.previousElementSibling
  const link = next?.querySelector('a')
  if (link) link.focus()
  else focusHeading()
}
