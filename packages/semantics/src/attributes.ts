/** Attributes that every adapter sets on the spans it creates. All other names follow the OpenTelemetry semantic conventions. */
export const FW = {
  /** Framework id, such as `nestjs` */
  name: 'fw.name',
  /** The common layer shared by every framework. See `LAYERS`. */
  layer: 'fw.layer',
  /** What the framework itself calls this step, such as `preHandler hook` */
  native: 'fw.native',
  /** The part of the app that a step comes from, such as a plugin in Elysia or a module in NestJS */
  module: 'fw.module',
  /** The declared field that failed validation and its rule, such as `body.amount: Expected number`. Never the value that was sent. */
  invalid: 'fw.invalid',
} as const

/** The header the SDK uses to send the project's API key */
export const API_KEY_HEADER = 'x-vitthas-key'
