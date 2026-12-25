/** Attributes that every adapter sets on the spans it creates. All other names follow the OpenTelemetry semantic conventions. */
export const FW = {
  /** Framework id, such as `nestjs` */
  name: 'fw.name',
  /** The common layer shared by every framework. See `LAYERS`. */
  layer: 'fw.layer',
  /** What the framework itself calls this step, such as `preHandler hook` */
  native: 'fw.native',
} as const

/** The header the SDK uses to send the project's API key */
export const API_KEY_HEADER = 'x-vitthas-key'
