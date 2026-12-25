import { getRuntime, type RequestLayer } from './runtime'

/** ชื่อที่ชุมชน Node.js ใช้กับฟังก์ชันตรวจสิทธิ์ และฟังก์ชันอ่านหรือตรวจข้อมูลขาเข้า */
const CONVENTIONS: [RegExp, RequestLayer][] = [
  [/auth|guard|permission|jwt|csrf|acl|rbac/i, 'guard'],
  [/^(?:require|ensure|verify|check|is|has|can|only|protect|restrict)(?=[A-Z_])/, 'guard'],
  [/valid|schema|parse|multer|sanitiz/i, 'pipe'],
]

/**
 * เฟรมเวิร์กที่ใช้ฟังก์ชันแบบเดียวกันทุกหน้าที่ไม่บอกว่าตัวไหนตรวจสิทธิ์ จึงดูจากชื่อ
 * ชื่อที่เดาผิดแก้ได้ด้วยตัวเลือก `layers`
 */
export function layerOf(name: string, fallback: RequestLayer): RequestLayer {
  const declared = getRuntime()?.layers[name]
  return declared ?? CONVENTIONS.find(([pattern]) => pattern.test(name))?.[1] ?? fallback
}
