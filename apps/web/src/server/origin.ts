const READ_ONLY = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * ที่อยู่ที่เปิดหน้าเว็บนี้ได้ ไม่ได้กำหนด PUBLIC_URL ก็ใช้ได้จากทุกที่อยู่ที่เปิดถึงเครื่องนี้
 * เช่น localhost หรือ IP ในวงแลน คำขอจากเว็บอื่นมี Origin ไม่ตรงกับ Host จึงยังแยกออก
 */
export function trustedOrigins(headers: Headers, publicUrl?: string) {
  const host = headers.get('host')
  return [
    ...(host ? [`http://${host}`, `https://${host}`] : []),
    ...(publicUrl ? [new URL(publicUrl).origin] : []),
  ]
}

/** cookie แบบ SameSite=Lax ยังถูกส่งจากแอปอื่นบน localhost คนละ port จึงต้องตรวจ Origin เองก่อนแก้ข้อมูล */
export function isForeignWrite({ method, headers }: Request, publicUrl?: string) {
  const origin = headers.get('origin')
  return !!origin && !READ_ONLY.has(method) && !trustedOrigins(headers, publicUrl).includes(origin)
}
