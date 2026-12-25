import { REQUEST_ID, requestId } from './log'

export class HttpError extends Error {
  override name = 'HttpError'
  constructor(
    readonly target: string,
    readonly upstreamStatus: number,
  ) {
    super(`${target} responded ${upstreamStatus}`)
  }
}

export async function requestJson<T>(url: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const response = await fetch(url, {
    method: init.method ?? 'GET',
    headers: { 'content-type': 'application/json', [REQUEST_ID]: requestId() ?? '' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) throw new HttpError(new URL(url).hostname, response.status)
  return (await response.json()) as T
}
