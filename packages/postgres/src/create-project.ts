import type { SampleStatus } from '@vitthas/contracts'
import { and, eq, isNotNull } from 'drizzle-orm'
import { createApiKey } from './api-key'
import type { Database } from './client'
import { organization, project, samplingPolicy } from './schema'

type NewProject = { organizationId: string; name: string; createdBy?: string; sample?: SampleStatus }

/** A name without Latin letters has no readable slug, so use a neutral word with a number */
const slugOf = (name: string) =>
  name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'project'

type SampleProject = Required<Omit<NewProject, 'createdBy'>>

/**
 * An organization has at most one sample project of each name. Creating it again removes the old one, so data of two rounds never mixes.
 * Locks the organization row, so clicking twice at once does not create two projects.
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

/** A project needs a sampling policy and an API key to be usable, so all are created together or not at all */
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
    const apiKey = await createApiKey(tx, { projectId: created.id, name: 'First key', createdBy })
    return { project: created, apiKey }
  })
