/** Only counts and accepts, because this measures the cost inside the app, not the cost of the backend. */
export function startCollector() {
  const received = { spans: 0, bytes: 0 }
  const collector = Bun.serve({
    port: 0,
    hostname: '0.0.0.0',
    async fetch(request) {
      const body = new Uint8Array(await request.arrayBuffer())
      const json = request.headers.get('content-encoding') === 'gzip' ? Bun.gunzipSync(body) : body
      received.bytes += body.byteLength
      received.spans += new TextDecoder().decode(json).split('"spanId":').length - 1
      return Response.json({})
    },
  })
  /** Accepts connections but never answers. Worse than being down, because the app has to wait for the timeout. */
  const silent = Bun.serve({
    port: 0,
    hostname: '0.0.0.0',
    idleTimeout: 0,
    fetch: () => new Promise<Response>(() => {}),
  })
  const urlOf = ({ port }: { port?: number }) => `http://host.docker.internal:${port}`
  return {
    url: urlOf(collector),
    silentUrl: urlOf(silent),
    /** What arrived since the last call. */
    take() {
      const taken = { ...received }
      received.spans = 0
      received.bytes = 0
      return taken
    },
    stop: () => Promise.all([collector.stop(true), silent.stop(true)]),
  }
}
