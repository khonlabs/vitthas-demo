import { openapi } from '@elysia/openapi'
import { Elysia, ElysiaError, HTTPError, problem } from 'elysia'
import { z } from 'zod'
import type { Context } from './context'
import { account } from './modules/account'
import { connection } from './modules/connection'
import { planned } from './modules/planned'
import { projects } from './modules/projects'
import { telemetry } from './modules/telemetry'

/** API ทั้งหมดของหน้าเว็บ type ของแอปนี้คือสิ่งที่ client ใช้ จึงไม่ต้องสร้างโค้ดหรือเขียน type ซ้ำ */
export const createApp = (context: Context) =>
  new Elysia({ prefix: '/api' })
    .onError(Error, ({ error }) => {
      if (error instanceof HTTPError || error instanceof ElysiaError) return
      context.log.error('API ทำงานไม่สำเร็จ', { error })
      return problem(500, { detail: 'ระบบมีปัญหา ลองใหม่อีกครั้ง ถ้ายังไม่หายให้ดู log ของ web' })
    })
    .use(
      openapi({
        documentation: { info: { title: 'Vitthas API', version: '1' } },
        mapJsonSchema: { zod: z.toJSONSchema },
      }),
    )
    .get('/health', () => ({ status: 'ok' }))
    .use(account(context))
    .use(projects(context))
    .use(connection(context))
    .use(telemetry(context))
    .use(planned(context))

export type App = ReturnType<typeof createApp>
