import type { KnownFramework } from './frameworks'

/** The SDK version served by the trace receiver */
export const SDK_VERSION = '0.1.0'

/** Frameworks with a Vitthas adapter. The others use standard OpenTelemetry. */
export const ADAPTERS = ['elysia', 'nestjs'] as const satisfies KnownFramework[]

export type Adapter = (typeof ADAPTERS)[number]

/** The trace receiver serves this file at `/sdk/<file name>`, so the version always matches the receiver */
export const sdkFile = (adapter: Adapter) => `vitthas-${adapter}-${SDK_VERSION}.tgz`
