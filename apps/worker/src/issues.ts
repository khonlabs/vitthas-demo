import { type Database, schema } from '@vitthas/postgres'
import { type Column, sql } from 'drizzle-orm'

const { issue } = schema

export type FoundIssue = Pick<
  typeof issue.$inferInsert,
  | 'projectId'
  | 'kind'
  | 'fingerprint'
  | 'title'
  | 'service'
  | 'routeId'
  | 'evidence'
  | 'suspectDeploymentId'
  | 'firstSeenAt'
  | 'lastSeenAt'
>

/** PostgreSQL รับพารามิเตอร์ได้ 65,535 ตัวต่อคำสั่ง */
const BATCH = 1000

const found = (column: Column) => sql`excluded.${sql.identifier(column.name)}`

/** เกิดหลังเวลาที่กดว่าแก้แล้ว trace ของเหตุการณ์เก่าที่มาถึงช้าไม่ทำให้เปิดใหม่ */
const recurred = sql`(${issue.status} = 'resolved' and ${found(issue.lastSeenAt)} > ${issue.resolvedAt})`

/**
 * ช่วงแรกหลักฐานยังเปลี่ยนตามข้อมูลที่เข้ามา หลังจากนั้นคงไว้
 * คำอธิบายจาก AI อ้างหลักฐานชุดนี้ และผู้ใช้ต้องอ่านได้แม้ telemetry หมดอายุ
 */
const settling = sql`(${recurred} or now() < coalesce(${issue.reopenedAt}, ${issue.createdAt}) + interval '2 hours')`

const whileSettling = (column: Column) => sql`case when ${settling} then ${found(column)} else ${column} end`
const clearedWhenRecurred = (column: Column) => sql`case when ${recurred} then null else ${column} end`

/**
 * บันทึกปัญหาที่ตัวตรวจจับพบ เรียกซ้ำด้วยข้อมูลเดิมได้โดยผลไม่เปลี่ยน
 * ปัญหาที่ผู้ใช้เลือกไม่สนใจคงสถานะนั้นไว้ ส่วนที่แก้แล้วเปิดใหม่เมื่อเกิดซ้ำ
 */
export async function saveIssues(postgres: Database, issues: FoundIssue[]) {
  for (let start = 0; start < issues.length; start += BATCH)
    await postgres
      .insert(issue)
      .values(issues.slice(start, start + BATCH))
      .onConflictDoUpdate({
        target: [issue.projectId, issue.fingerprint],
        // ทุกนิพจน์เห็นค่าก่อนแก้ ลำดับของบรรทัดจึงไม่มีผล
        set: {
          title: whileSettling(issue.title),
          routeId: whileSettling(issue.routeId),
          evidence: whileSettling(issue.evidence),
          firstSeenAt: sql`least(${issue.firstSeenAt}, ${found(issue.firstSeenAt)})`,
          lastSeenAt: sql`greatest(${issue.lastSeenAt}, ${found(issue.lastSeenAt)})`,
          status: sql`case when ${recurred} then 'open' else ${issue.status} end`,
          reopenedAt: sql`case when ${recurred} then ${found(issue.lastSeenAt)} else ${issue.reopenedAt} end`,
          resolvedAt: clearedWhenRecurred(issue.resolvedAt),
          resolvedBy: clearedWhenRecurred(issue.resolvedBy),
          // deploy ที่ทำให้กลับมาเกิดซ้ำเป็นคนละตัวกับที่ทำให้เกิดครั้งแรก
          suspectDeploymentId: sql`case when ${recurred} then ${found(issue.suspectDeploymentId)}
            else coalesce(${issue.suspectDeploymentId}, ${found(issue.suspectDeploymentId)}) end`,
        },
      })
}
