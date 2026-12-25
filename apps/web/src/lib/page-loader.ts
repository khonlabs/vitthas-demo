/**
 * เข้าหน้าใหม่ให้รอข้อมูลก่อนจึงเปลี่ยนหน้า ส่วนเปลี่ยนตัวกรองในหน้าเดิมไม่ต้องรอ
 * useQuery ในหน้าจะแสดงชุดเดิมไว้จนกว่าชุดใหม่จะมา และเป็นคนรายงานเมื่อโหลดไม่สำเร็จ
 */
export async function awaitOnEnter(cause: 'enter' | 'stay' | 'preload', ...data: Promise<unknown>[]) {
  const loaded = Promise.all(data)
  if (cause === 'stay') loaded.catch(() => {})
  else await loaded
}
