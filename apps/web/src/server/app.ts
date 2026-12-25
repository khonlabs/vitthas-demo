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
import { issues } from './modules/issues'
import { organizations } from './modules/organizations'
import { projects } from './modules/projects'
import { sampling } from './modules/sampling'
import { telemetry } from './modules/telemetry'
import { isForeignWrite } from './origin'

/** API ทั้งหมดของหน้าเว็บ type ของแอปนี้คือสิ่งที่ client ใช้ จึงไม่ต้องสร้างโค้ดหรือเขียน type ซ้ำ */
export const createApp = (context: Context) =>
  new Elysia({ prefix: '/api' })
    .onError(Error, ({ error }) => {
      if (error instanceof HTTPError || error instanceof ElysiaError) return
      context.log.error('API ทำงานไม่สำเร็จ', { error })
      return problem(500, { detail: 'ระบบมีปัญหา ลองใหม่อีกครั้ง ถ้ายังไม่หายให้ดู log ของ web' })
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
    .use(sampling(context))
    .use(telemetry(context))
    .use(errors(context))
    .use(deploys(context))
    .use(issues(context))
    .use(alerts(context))
    .use(emailSettings(context))

export type App = ReturnType<typeof createApp>
