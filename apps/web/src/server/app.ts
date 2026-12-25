import { openapi } from '@elysia/openapi'
import { Elysia, ElysiaError, HTTPError, problem } from 'elysia'
import { z } from 'zod'
import type { Context } from './context'
import { ForeignOriginError } from './errors'
import { account } from './modules/account'
import { aiSettings } from './modules/ai-settings'
import { alerts } from './modules/alerts'
import { connection } from './modules/connection'
import { deploys } from './modules/deploys'
import { emailSettings } from './modules/email-settings'
import { errors } from './modules/errors'
import { healthChecks } from './modules/health-checks'
import { issues } from './modules/issues'
import { organizations } from './modules/organizations'
import { projects } from './modules/projects'
import { sampling } from './modules/sampling'
import { telemetry } from './modules/telemetry'
import { isForeignWrite } from './origin'

/** The whole API of the web app. The client uses the type of this app, so no code is generated and no type is written twice. */
export const createApp = (context: Context) =>
  new Elysia({ prefix: '/api' })
    .onError(Error, ({ error }) => {
      if (error instanceof HTTPError || error instanceof ElysiaError) return
      context.log.error('API request failed', { error })
      return problem(500, {
        detail: 'Something went wrong. Try again. If it keeps failing, check the web log.',
      })
    })
    .onRequest(({ request }) => {
      if (isForeignWrite(request, context.publicUrl)) throw new ForeignOriginError()
    })
    .use(
      openapi({
        documentation: { info: { title: 'Vitthas API', version: '1' } },
        mapJsonSchema: { zod: z.toJSONSchema },
      }),
    )
    .get('/health', () => ({ status: 'ok' }))
    .use(account(context))
    .use(organizations(context))
    .use(aiSettings(context))
    .use(projects(context))
    .use(connection(context))
    .use(healthChecks(context))
    .use(sampling(context))
    .use(telemetry(context))
    .use(errors(context))
    .use(deploys(context))
    .use(issues(context))
    .use(alerts(context))
    .use(emailSettings(context))

export type App = ReturnType<typeof createApp>
