import type { Issue } from '@vitthas/contracts'
import { percent, signedMs } from '~/lib/format'

/** The cause in a few words, from the piece of evidence that says it best. For lists. */
export function causeOf({ kind, evidence }: Issue) {
  for (const item of evidence)
    switch (item.type) {
      case 'exception':
        // The title of an error already has its type
        return kind === 'error' ? `Thrown in ${item.thrownIn}` : `${item.exceptionType} in ${item.thrownIn}`
      case 'repeated_query':
        return item.statement
      case 'dependency':
        return `Waiting takes ${percent(item.share)} of the request`
      case 'metric':
        if (item.metric === 'layer_time') return `${item.label} layer ${signedMs(item.after - item.before)}`
        break
      case 'deployment':
      case 'span':
        break
    }
}
