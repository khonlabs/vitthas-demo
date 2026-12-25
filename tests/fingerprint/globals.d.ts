/** Provided by telemetry.mjs, which loads before the app */
declare global {
  function recordError(error: unknown, request: { headers: unknown }, route: string): void
  function ready(server: unknown): void
}

export {}
