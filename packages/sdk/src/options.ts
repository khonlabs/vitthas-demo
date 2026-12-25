import { readFileSync } from 'node:fs'
import { API_KEY_HEADER } from '@vitthas/semantics'
import type { RequestLayer } from './runtime'

/** ทุกค่ามีตัวแปรมาตรฐานของ OpenTelemetry ใช้แทนได้ แอปที่ตั้ง `.env` ไว้แล้วจึงไม่ต้องใส่อะไรเลย */
export type VitthasOptions = {
  /** ชื่อบริการ เช่น `orders` ไม่ใส่จะใช้ `OTEL_SERVICE_NAME` หรือชื่อใน `package.json` */
  service?: string
  /** ที่อยู่ของตัวรับ เช่น `http://localhost:4318` ไม่ใส่จะใช้ `OTEL_EXPORTER_OTLP_ENDPOINT` */
  endpoint?: string
  /** key ของโปรเจกต์ ไม่ใส่จะใช้ `x-vitthas-key` ใน `OTEL_EXPORTER_OTLP_HEADERS` */
  apiKey?: string
  /** รุ่นที่กำลังรัน ใช้เทียบก่อนและหลัง deploy ไม่ใส่จะใช้ `OTEL_RESOURCE_ATTRIBUTES` หรือ `package.json` */
  version?: string
  /** เช่น `production` ไม่ใส่จะใช้ `OTEL_RESOURCE_ATTRIBUTES` หรือ `NODE_ENV` */
  environment?: string
  /** บอกชั้นของฟังก์ชันตามชื่อ เมื่อ SDK เดาจากชื่อแล้วไม่ตรง เช่น `{ tenant: 'guard' }` */
  layers?: Record<string, RequestLayer>
}

type Environment = Record<string, string | undefined>

const DEFAULT_ENDPOINT = 'http://localhost:4318'

/** ที่อยู่เต็มสำหรับส่ง trace รับได้ทั้งที่อยู่หลักและที่อยู่ที่ลงท้ายด้วย `/v1/traces` แล้ว */
export function tracesUrl({ endpoint }: VitthasOptions, env: Environment = process.env) {
  if (!endpoint && env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT) return env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT
  const url = new URL(endpoint || env.OTEL_EXPORTER_OTLP_ENDPOINT || DEFAULT_ENDPOINT)
  if (!url.pathname.endsWith('/v1/traces')) url.pathname = `${url.pathname.replace(/\/$/, '')}/v1/traces`
  return url.href
}

export function hasApiKey({ apiKey }: VitthasOptions, env: Environment = process.env) {
  const headers = env.OTEL_EXPORTER_OTLP_TRACES_HEADERS ?? env.OTEL_EXPORTER_OTLP_HEADERS ?? ''
  return Boolean(apiKey) || headers.toLowerCase().includes(`${API_KEY_HEADER}=`)
}

/** ชื่อและรุ่นของแอปตาม `package.json` ในโฟลเดอร์ที่รัน */
export function packageInfo(): { name?: string; version?: string } {
  try {
    return JSON.parse(readFileSync('package.json', 'utf8'))
  } catch {
    return {}
  }
}
