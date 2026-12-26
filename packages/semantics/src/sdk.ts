import type { KnownFramework } from './frameworks'

/**
 * The version of the SDK that the Connect page installs. It has nothing to do with the version of Vitthas.
 * Raise it with the first change after a release. Packing the SDK fails if a published version changes.
 */
export const SDK_VERSION = '0.4.0'

/** Frameworks with a Vitthas adapter. The others use standard OpenTelemetry. */
export const ADAPTERS = ['elysia', 'nestjs', 'hono'] as const satisfies KnownFramework[]

export type Adapter = (typeof ADAPTERS)[number]

/** The trace receiver serves this file at `/sdk/<file name>`, next to the files of every older version */
export const sdkFile = (adapter: Adapter) => `vitthas-${adapter}-${SDK_VERSION}.tgz`

/** Starts the version of an app that does not say which commit it runs. The rest is made from its code, as in `build a1b2c3d`. */
export const BUILD_PREFIX = 'build '
