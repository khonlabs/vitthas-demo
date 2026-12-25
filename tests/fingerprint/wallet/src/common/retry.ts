export class RetryError extends Error {
  override name = 'RetryError'
}

export async function withRetry<T>(run: () => Promise<T>, attempts = 3): Promise<T> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await run()
    } catch {}
  }
  throw new RetryError(`Gave up after ${attempts} attempts`)
}
