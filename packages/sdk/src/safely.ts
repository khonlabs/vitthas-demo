import { warn } from './log'

let warned = false

/**
 * Runs work that only measures. The app has to go on as if the SDK were not there, so a mistake here costs one measurement,
 * and never throws into the app or takes the place of the app's own error.
 */
export function safely<T>(work: () => T): T | undefined {
  try {
    return work()
  } catch (error) {
    if (!warned)
      warn(
        `Could not measure a step. Your app keeps working as usual. Please report this: ${describe(error)}`,
      )
    warned = true
    return undefined
  }
}

function describe(error: unknown) {
  try {
    return String((error as Error | undefined)?.stack ?? error)
  } catch {
    return 'unknown error'
  }
}
