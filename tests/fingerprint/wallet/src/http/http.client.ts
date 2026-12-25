export class UpstreamError extends Error {
  override name = 'UpstreamError'
}

export class HttpClient {
  async get(path: string) {
    const response = await fetch(`${process.env.UPSTREAM_URL}${path}`)
    if (!response.ok) throw new UpstreamError(`Upstream responded ${response.status}`)
    return response.json()
  }
}
