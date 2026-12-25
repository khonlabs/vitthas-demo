import type { ReportDeployInput } from '@vitthas/contracts'
import { type Database, schema } from '@vitthas/postgres'

const { deployment } = schema

/** CI may report before or after the worker detects the new version. Details from CI are added to the same row. */
export async function reportDeploy(db: Database, projectId: string, input: ReportDeployInput) {
  const { service, environment, version, filesChanged, deployedAt } = input
  const details = {
    source: 'reported' as const,
    commitSha: input.commit ?? null,
    message: input.message ?? null,
    author: input.author ?? null,
    filesChanged,
    ...(deployedAt && { deployedAt: new Date(deployedAt) }),
  }
  await db
    .insert(deployment)
    .values({ projectId, service, environment, version, deployedAt: new Date(), ...details })
    .onConflictDoUpdate({
      target: [deployment.projectId, deployment.service, deployment.environment, deployment.version],
      set: details,
    })
}
