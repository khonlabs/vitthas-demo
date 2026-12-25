import type { KnownFramework } from './frameworks'

/** รุ่นของ SDK ที่ตัวรับ trace แจก */
export const SDK_VERSION = '0.1.0'

/** เฟรมเวิร์กที่มี adapter ของ Vitthas ตัวอื่นใช้ OpenTelemetry มาตรฐาน */
export const ADAPTERS = ['elysia', 'nestjs'] as const satisfies KnownFramework[]

export type Adapter = (typeof ADAPTERS)[number]

/** ตัวรับ trace แจกไฟล์นี้ที่ `/sdk/<ชื่อไฟล์>` จึงได้รุ่นที่ตรงกับตัวรับเสมอ */
export const sdkFile = (adapter: Adapter) => `vitthas-${adapter}-${SDK_VERSION}.tgz`
