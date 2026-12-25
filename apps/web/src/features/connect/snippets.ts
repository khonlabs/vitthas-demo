import { type Adapter, sdkFile } from '@vitthas/semantics'

/** Stands in for the real key when it can't be shown, because a key is only visible once. */
export const KEY_PLACEHOLDER = 'vt_YOUR_API_KEY'

export type Setup = Adapter | 'standard'

type Connection = { endpoint: string; apiKey?: string }

/** The Vitthas SDK only sends traces anyway. Standard OpenTelemetry has to be told. */
const TRACES_ONLY = `OTEL_METRICS_EXPORTER=none
OTEL_LOGS_EXPORTER=none
`

const EVERY_DEPLOY = `
# Change this with every deploy, so you can tell which version a problem started in
OTEL_RESOURCE_ATTRIBUTES=service.version=1.0.0`

/** The Vitthas SDK finds the commit on most hosts, and a version that nobody changes would hide it. */
const UNKNOWN_HOST = `
# The version is the commit on Coolify, Railway, Render, Heroku or a git checkout.
# Anywhere else, set it with every deploy, so you can tell which version a problem started in
# OTEL_RESOURCE_ATTRIBUTES=service.version=1.0.0`

/** Standard OpenTelemetry variables. They work with the Vitthas SDK and with the SDK of any language. */
export const envFile = (setup: Setup, { endpoint, apiKey = KEY_PLACEHOLDER }: Connection) =>
  `OTEL_SERVICE_NAME=my-api
OTEL_EXPORTER_OTLP_ENDPOINT=${endpoint}
OTEL_EXPORTER_OTLP_HEADERS=x-vitthas-key=${apiKey}
${setup === 'standard' ? TRACES_ONLY + EVERY_DEPLOY : UNKNOWN_HOST}`

/** Sends an empty batch, so the address and key can be checked without putting fake data in the project. */
export const testCommand = ({ endpoint, apiKey = KEY_PLACEHOLDER }: Connection) =>
  `curl -i ${endpoint}/v1/traces -H "x-vitthas-key: ${apiKey}" -H "content-type: application/json" -d "{}"`

/** An address that an app in Docker can't reach. */
export const isLocal = (endpoint: string) => ['localhost', '127.0.0.1'].includes(new URL(endpoint).hostname)

type Guide = { title: string; note: string; file: string; code: string }

const GUIDES: Record<Adapter, Guide> = {
  elysia: {
    title: 'Add this before your first route',
    note: 'For Elysia v1. To see the time spent in each service, also call traceService(OrderService).',
    file: 'src/index.ts',
    code: `import { vitthas } from '@vitthas/elysia'
import { Elysia } from 'elysia'

const app = new Elysia().use(vitthas())`,
  },
  nestjs: {
    title: 'Add this to your root module',
    note: 'For NestJS 11 and later. Your controllers and providers stay as they are.',
    file: 'src/app.module.ts',
    code: `import { Module } from '@nestjs/common'
import { VitthasModule } from '@vitthas/nestjs'

@Module({
  imports: [VitthasModule.forRoot()],
})
export class AppModule {}`,
  },
  hono: {
    title: 'Wrap your app where you create it',
    note: 'For Hono 4 and 5. To see the time spent in each service, also call traceService(OrderService).',
    file: 'src/index.ts',
    code: `import { vitthas } from '@vitthas/hono'
import { Hono } from 'hono'

const app = vitthas(new Hono())`,
  },
}

/** The receiver hands out the SDK itself, so no account or registry is needed. */
export const adapterGuide = (adapter: Adapter, endpoint: string) => ({
  install: `bun add ${endpoint}/sdk/${sdkFile(adapter)}`,
  ...GUIDES[adapter],
})

const AUTO = '@opentelemetry/auto-instrumentations-node'

export const STANDARD_COMMANDS = `bun add @opentelemetry/api ${AUTO}
bun --preload ${AUTO}/register app.js`
