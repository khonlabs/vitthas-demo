/** ชื่อ attribute รุ่นก่อนที่ instrumentation จำนวนมากยังส่งมา กับชื่อที่ใช้แทนใน semantic conventions รุ่น stable */
const RENAMED: Record<string, string> = {
  'http.method': 'http.request.method',
  'http.status_code': 'http.response.status_code',
  'http.target': 'url.path',
  'http.url': 'url.full',
  'net.peer.name': 'server.address',
  'db.system': 'db.system.name',
  'db.statement': 'db.query.text',
  'db.name': 'db.namespace',
  'db.operation': 'db.operation.name',
  'messaging.destination': 'messaging.destination.name',
}

/** ส่วนอื่นของระบบรู้จักชื่อเดียว ไม่ว่าแอปจะใช้ instrumentation รุ่นไหน */
export const stableName = (key: string) => RENAMED[key] ?? key
