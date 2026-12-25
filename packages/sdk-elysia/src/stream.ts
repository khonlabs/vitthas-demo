type Iterating = { next?: unknown }

const isIterating = (answer: unknown): answer is Iterating =>
  typeof answer === 'object' &&
  answer !== null &&
  'next' in answer &&
  typeof answer.next === 'function' &&
  (Symbol.asyncIterator in answer || Symbol.iterator in answer)

/**
 * With `.trace()` on, Elysia copies a streamed answer to find out how long it takes. The copy breaks the app in two ways:
 * an answer that also has headers is sent as `{}`, and an error halfway is thrown where nobody can catch it, which ends the process.
 * Elysia tells a stream by its `next` method, so the method is hidden while Elysia looks, and the stream is sent as it is without the SDK.
 */
export class StreamGuard {
  #looking = false
  #reveal: (() => void) | undefined

  /** Elysia is about to call the handler */
  start() {
    this.#looking = true
  }

  /** The handler has answered, but Elysia has not looked at the answer yet */
  hide(answer: unknown) {
    if (!this.#looking || !isIterating(answer)) return
    const own = Object.getOwnPropertyDescriptor(answer, 'next')
    if (!Reflect.defineProperty(answer, 'next', { value: undefined, configurable: true })) return
    this.#reveal = () => {
      if (own) Object.defineProperty(answer, 'next', own)
      else delete answer.next
    }
  }

  /** Elysia has looked, and sends the answer next */
  stop() {
    this.#looking = false
    this.#reveal?.()
    this.#reveal = undefined
  }
}
