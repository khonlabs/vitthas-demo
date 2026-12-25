/** The incidents in the language of the thesis. */
export const CAUSES: Record<string, string> = {
  'order-history-items': 'ดึงรายการสินค้าทีละคำสั่งซื้อในลูป (N+1)',
  'search-descriptions': 'ค้นหาข้อความที่ไม่มี index รองรับ',
  'coupon-details': 'ไม่ตรวจว่าพบคูปองหรือไม่',
  'hashed-sessions': 'คำนวณ hash ที่ช้าในขั้นตรวจสิทธิ์ทุกคำขอ',
  'effective-prices': 'บริการปลายทางอ่านราคาจากตารางที่ไม่มี index',
  'shipment-status': 'เรียกผู้ให้บริการขนส่งในทุกคำขอ',
  'slow-payments': 'ผู้ให้บริการชำระเงินช้าลงเอง',
  'failing-payments': 'ผู้ให้บริการชำระเงินล้มเหลวเป็นบางครั้ง',
}
