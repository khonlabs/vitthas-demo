import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { launchTracedApp, outline, type TracedApp } from '@vitthas/testing/traced-app'
import { always } from './by-chance'

/** Run `bun run infra` first */
const REDIS_URL = 'redis://localhost:6379'

describe.each(['bun', 'node'] as const)('NestJS app with a BullMQ queue, on %s', (runtime) => {
  let app: TracedApp
  beforeAll(async () => {
    app = await launchTracedApp(`${import.meta.dir}/queue-app.ts`, {
      runtime,
      env: { REDIS_URL, QUEUE_PREFIX: `test-${crypto.randomUUID()}` },
    })
  })
  afterAll(() => app[Symbol.asyncDispose]())

  /** Calls the app and waits until the job that it queued has run */
  async function queue(to: string) {
    const { spans } = await app.request(`/mail/${to}`)
    const { traceId } = spans[0]!
    return app.collector.waitFor((all) => {
      const trace = all.filter((span) => span.traceId === traceId)
      return trace.some((span) => span.layer === 'job') ? trace : undefined
    })
  }

  test.concurrent('a job continues the trace of the request that queued it', async () => {
    const spans = await queue('heng')
    expect(always(outline(spans)).filter((line) => !/ db /.test(line))).toEqual([
      'request GET /mail/:to',
      '  handler MailController.welcome',
      '    external add mail.welcome',
      '      job MailProcessor.process',
      '        provider MailClient.send',
    ])
    expect(spans.find((span) => span.layer === 'job')!.attributes).toMatchObject({
      'messaging.system': 'bullmq',
      'messaging.destination.name': 'mail',
      'bullmq.job.name': 'welcome',
      'bullmq.job.attempt': '1',
    })
  })

  test.concurrent('a job that fails does not make the request that queued it fail', async () => {
    const spans = await queue('nobody')
    expect(spans.filter((span) => span.failed).map((span) => span.layer)).toEqual(['provider', 'job'])
  })

  test.concurrent(
    'every run of a repeated job is its own trace, and not part of the request that set it up',
    async () => {
      const { spans } = await app.request('/mail/every-second')
      const runs = await app.collector.waitFor((all) => {
        const found = all.filter((span) => span.attributes['bullmq.job.name'] === 'digest')
        return found.length > 1 ? found : undefined
      })
      expect(new Set([spans[0]!, ...runs].map((span) => span.traceId)).size).toBe(runs.length + 1)
    },
  )
})
