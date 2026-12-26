import { readFileSync } from 'node:fs'
import { API_KEY_HEADER } from '@vitthas/semantics'
import type { RequestLayer } from './runtime'

/** Every value can come from a standard OpenTelemetry variable instead, so an app with a `.env` needs none of these */
export type VitthasOptions = {
  /** Service name, such as `orders`. Defaults to `OTEL_SERVICE_NAME` or the name in `package.json`. */
  service?: string
  /** Address of the receiver, such as `http://localhost:4318`. Defaults to `OTEL_EXPORTER_OTLP_ENDPOINT`. */
  endpoint?: string
  /** The project's key. Defaults to `x-vitthas-key` in `OTEL_EXPORTER_OTLP_HEADERS`. */
  apiKey?: string
  /**
   * The running version, used to compare before and after a deploy.
   * Defaults to `OTEL_RESOURCE_ATTRIBUTES`, then the commit that the host deployed, then an ID made from the files of the app.
   * On a developer's machine it is the version in `package.json`.
   */
  version?: string
  /** Such as `production`. Defaults to `OTEL_RESOURCE_ATTRIBUTES` or `NODE_ENV`. */
  environment?: string
  /** Sets the layer of a function by name when the SDK guesses wrong, such as `{ tenant: 'guard' }` */
  layers?: Record<string, RequestLayer>
}

type Environment = Record<string, string | undefined>

const DEFAULT_ENDPOINT = 'http://localhost:4318'

/** The full address for sending traces. Accepts the base address or one that already ends with `/v1/traces`. */
export function tracesUrl({ endpoint }: VitthasOptions, env: Environment = process.env) {
  if (!endpoint && env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT) return env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT
  const url = new URL(endpoint || env.OTEL_EXPORTER_OTLP_ENDPOINT || DEFAULT_ENDPOINT)
  if (!url.pathname.endsWith('/v1/traces')) url.pathname = `${url.pathname.replace(/\/$/, '')}/v1/traces`
  return url.href
}

export function hasApiKey({ apiKey }: VitthasOptions, env: Environment = process.env) {
  const headers = env.OTEL_EXPORTER_OTLP_TRACES_HEADERS ?? env.OTEL_EXPORTER_OTLP_HEADERS ?? ''
  return Boolean(apiKey) || headers.toLowerCase().includes(`${API_KEY_HEADER}=`)
}

/** Name and version of the app from the `package.json` in the working folder */
export function packageInfo(): { name?: string; version?: string } {
  try {
    return JSON.parse(readFileSync('package.json', 'utf8'))
  } catch {
    return {}
  }
}
