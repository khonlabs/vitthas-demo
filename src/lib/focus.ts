export const pageHeading = () => document.querySelector<HTMLElement>('#main h1')

/** ให้โฟกัสมีที่อยู่เมื่อปุ่มที่กดหายไปหรือเปลี่ยนหน้า ไม่อย่างนั้นคนใช้คีย์บอร์ดต้องเริ่ม Tab ใหม่ */
export const focusHeading = () => pageHeading()?.focus({ preventScroll: true })
