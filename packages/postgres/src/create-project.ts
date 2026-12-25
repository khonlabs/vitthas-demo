import { generateApiKey } from './api-key'
import type { Database } from './client'
import { apiKey, project, samplingPolicy } from './schema'

type NewProject = { name: string; createdBy?: string; isSample?: boolean }

/** ชื่อภาษาไทยล้วนแปลงเป็น slug ที่อ่านออกไม่ได้ จึงใช้คำกลางแล้วต่อเลข */
const slugOf = (name: string) =>
  name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'project'

/** โปรเจกต์ที่ใช้งานได้ทันทีต้องมีนโยบาย sampling และ API key ตั้งแต่แรก จึงสร้างพร้อมกันหรือไม่สร้างเลย */
export const createProject = (db: Database, { name, createdBy, isSample }: NewProject) =>
  db.transaction(async (tx) => {
    const base = slugOf(name)
    const insert = (slug: string) =>
      tx.insert(project).values({ slug, name, createdBy, isSample }).onConflictDoNothing().returning()

    let [created] = await insert(base)
    for (let n = 2; !created; n++) [created] = await insert(`${base}-${n}`)

    await tx.insert(samplingPolicy).values({ projectId: created.id })
    const { secret, ...stored } = generateApiKey()
    const [key] = await tx
      .insert(apiKey)
      .values({ projectId: created.id, name: 'คีย์แรก', createdBy, ...stored })
      .returning()
    return { project: created, apiKey: { ...key!, secret } }
  })
