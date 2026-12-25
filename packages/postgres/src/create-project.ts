import type { SampleStatus } from '@vitthas/contracts'
import { and, eq, isNotNull } from 'drizzle-orm'
import { createApiKey } from './api-key'
import type { Database } from './client'
import { organization, project, samplingPolicy } from './schema'

type NewProject = { organizationId: string; name: string; createdBy?: string; sample?: SampleStatus }

/** ชื่อภาษาไทยล้วนแปลงเป็น slug ที่อ่านออกไม่ได้ จึงใช้คำกลางแล้วต่อเลข */
const slugOf = (name: string) =>
  name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'project'

type SampleProject = Required<Omit<NewProject, 'createdBy'>>

/**
 * โปรเจกต์ตัวอย่างชื่อเดียวกันมีได้หนึ่งเดียวในองค์กร สร้างใหม่แล้วของเดิมหายไป ข้อมูลของสองรอบจึงไม่ปนกัน
 * ล็อกแถวขององค์กร กดพร้อมกันสองครั้งจึงไม่ได้สองโปรเจกต์
 */
export const recreateSampleProject = (db: Pick<Database, 'transaction'>, sample: SampleProject) =>
  db.transaction(async (tx) => {
    const { organizationId, name } = sample
    await tx.select().from(organization).where(eq(organization.id, organizationId)).for('update')
    await tx
      .delete(project)
      .where(
        and(eq(project.organizationId, organizationId), eq(project.name, name), isNotNull(project.sample)),
      )
    return createProject(tx, sample)
  })

/** โปรเจกต์ที่ใช้งานได้ทันทีต้องมีนโยบาย sampling และ API key ตั้งแต่แรก จึงสร้างพร้อมกันหรือไม่สร้างเลย */
export const createProject = (db: Pick<Database, 'transaction'>, { createdBy, ...input }: NewProject) =>
  db.transaction(async (tx) => {
    const base = slugOf(input.name)
    const insert = (slug: string) =>
      tx
        .insert(project)
        .values({ slug, createdBy, ...input })
        .onConflictDoNothing()
        .returning()

    let [created] = await insert(base)
    for (let n = 2; !created; n++) [created] = await insert(`${base}-${n}`)

    await tx.insert(samplingPolicy).values({ projectId: created.id })
    const apiKey = await createApiKey(tx, { projectId: created.id, name: 'คีย์แรก', createdBy })
    return { project: created, apiKey }
  })
