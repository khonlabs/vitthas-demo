import { createIsomorphicFn } from '@tanstack/react-start'
import { getCookie, getRequest } from '@tanstack/react-start/server'
import { type Clock, clockIn } from '@vitthas/core/format'

const COOKIE = 'time-zone'

/** Runs before the first paint. The server can't know the time zone, so the browser leaves it in a cookie. */
export const timeZoneScript = `document.cookie='${COOKIE}='+Intl.DateTimeFormat().resolvedOptions().timeZone+'; path=/; max-age=31536000; samesite=lax'`

const clocks = new WeakMap<Request, Clock>()
let local: Clock | undefined

/** Anyone can write anything in a cookie */
function clockFrom(timeZone = 'UTC') {
  try {
    return clockIn(timeZone)
  } catch {
    return clockIn('UTC')
  }
}

/** The clock of the person looking at the page, also while the page renders on the server */
export const viewerClock = createIsomorphicFn()
  .server(() => {
    const request = getRequest()
    const clock = clocks.get(request) ?? clockFrom(getCookie(COOKIE))
    clocks.set(request, clock)
    return clock
  })
  .client(() => (local ??= clockIn()))
