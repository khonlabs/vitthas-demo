import {
  type ApiKey,
  CreateApiKeyInputSchema,
  CreatedApiKeySchema,
  ProjectConnectionSchema,
} from '@vitthas/contracts'
import { createApiKey, schema } from '@vitthas/postgres'
import { and, eq, isNull } from 'drizzle-orm'
import { Elysia } from 'elysia'
import { z } from 'zod'
import type { Context } from '../context'
import { NotFoundError } from '../errors'
import { guards } from '../guards'

type ApiKeyRow = typeof schema.apiKey.$inferSelect

export const toApiKey = ({ id, name, prefix, createdAt, lastUsedAt }: ApiKeyRow): ApiKey => ({
  id,
  name,
  prefix,
  createdAt: createdAt.getTime(),
  lastUsedAt: lastUsedAt?.getTime() ?? null,
})

/** How to connect an app to a project: the receiver's address and API keys. */
export const connection = (context: Context) => {
  const { postgres, ingestEndpoint } = context
  return new Elysia({ name: 'connection', prefix: '/projects/:project' })
    .use(guards(context))
    .get(
      '/connection',
      { project: true, response: ProjectConnectionSchema },
      async ({ project, request }) => {
        const keys = await postgres.query.apiKey.findMany({
          where: { projectId: project.id, revokedAt: { isNull: true } },
          orderBy: { createdAt: 'asc' },
        })
        return { endpoint: ingestEndpoint(request.headers.get('host')), apiKeys: keys.map(toApiKey) }
      },
    )
    .post(
      '/api-keys',
      { project: true, body: CreateApiKeyInputSchema, response: CreatedApiKeySchema },
      async ({ project, user, body }) => {
        const key = await createApiKey(postgres, { projectId: project.id, createdBy: user.id, ...body })
        return { ...toApiKey(key), secret: key.secret }
      },
    )
    .delete(
      '/api-keys/:key',
      { project: true, params: z.object({ project: z.string(), key: z.uuid() }) },
      async ({ project, params, status }) => {
        const { apiKey } = schema
        const [revoked] = await postgres
          .update(apiKey)
          .set({ revokedAt: new Date() })
          .where(and(eq(apiKey.id, params.key), eq(apiKey.projectId, project.id), isNull(apiKey.revokedAt)))
          .returning({ id: apiKey.id })
        if (!revoked) throw new NotFoundError()
        return status(204)
      },
    )
}
