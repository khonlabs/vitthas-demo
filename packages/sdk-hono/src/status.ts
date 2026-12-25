/** `@hono/node-server` keeps what an answer was made with here, until something needs the real `Response` */
const UNBUILT = 'cache'

/**
 * The status of an answer, without changing it. With `@hono/node-server`, asking an answer for its status can build the real `Response`,
 * which adds a `content-type` that the app did not send.
 */
export function statusOf(response: Response): number | undefined {
  const key = Object.getOwnPropertySymbols(response).find(({ description }) => description === UNBUILT)
  const madeWith: unknown = key && Reflect.get(response, key)
  const status: unknown = Array.isArray(madeWith) ? madeWith[0] : undefined
  if (typeof status === 'number') return status
  try {
    return response.status
  } catch {
    // A status that does not exist, such as 0. The server finds it too when it sends the answer, and reports it.
    return undefined
  }
}
