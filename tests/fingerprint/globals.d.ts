/** ให้มาโดย telemetry.mjs ที่โหลดก่อนแอป */
declare global {
  function recordError(error: unknown, request: { headers: unknown }, route: string): void
  function ready(server: unknown): void
}

export {}
