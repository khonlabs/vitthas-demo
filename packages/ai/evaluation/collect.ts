/**
 * เก็บปัญหาที่ตัวตรวจจับพบในระบบจำลองไว้ใช้ทดสอบ รัน `bun run seed` แล้วรอให้หน้าปัญหาครบก่อน
 *
 *   bun packages/ai/evaluation/collect.ts
 */
import { join } from 'node:path'
import { connectPostgres } from '@vitthas/postgres'
import { readEnv } from '@vitthas/runtime'

const postgres = connectPostgres(readEnv().DATABASE_URL)
const issues = await postgres.query.issue.findMany({
  columns: { kind: true, title: true, evidence: true },
  orderBy: { kind: 'asc', title: 'asc' },
})
await Bun.write(join(import.meta.dir, 'issues.json'), JSON.stringify(issues, null, 1))
console.log(`เก็บไว้ ${issues.length} ปัญหา`)
await postgres.close()
