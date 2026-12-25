import { DeliveryError } from '@vitthas/alerts'
import type { AlertNotice } from '@vitthas/contracts'
import type { Context } from './context'
import { NotDeliveredError } from './errors'

/** Looks like a real message, so people know beforehand what their team will see. */
export const sampleNotice = ({ slug, name }: { slug: string; name: string }): AlertNotice => ({
  event: 'firing',
  test: true,
  project: { slug, name },
  rule: {
    name: 'Sample alert',
    metric: 'p95',
    routeId: null,
    route: null,
    threshold: 300,
    windowMinutes: 15,
  },
  incident: { start: Date.now(), end: null, peak: 512 },
  deploys: [],
  errors: [],
})

/** Waits for the test to be delivered. If it fails, people see the same reason the worker would run into. */
export async function confirmDelivery({ log }: Pick<Context, 'log'>, sending: Promise<void>) {
  try {
    await sending
  } catch (error) {
    if (!(error instanceof DeliveryError)) throw error
    log.warn('Could not send the test message', { error })
    throw new NotDeliveredError(error.message)
  }
}
