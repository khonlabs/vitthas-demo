import { APICallError, NoObjectGeneratedError, NoOutputGeneratedError, RetryError } from 'ai'

/** The AI answered, but nothing in the answer is supported by the evidence */
export class UngroundedError extends Error {
  override name = 'UngroundedError'
  constructor(readonly problems: string[]) {
    super(`The evidence does not support the answer: ${problems.join(' | ')}`)
  }
}

const MAX_DETAIL = 300

/** Google answers 400 for a bad key. Other providers answer 401 or 403. */
const isBadKey = ({ statusCode, responseBody }: APICallError) =>
  statusCode === 401 || statusCode === 403 || !!responseBody?.includes('API_KEY_INVALID')

function callFailure(error: APICallError) {
  const { statusCode } = error
  if (statusCode === undefined)
    return 'Could not reach the AI provider. Check the address and the internet connection of this server.'
  if (isBadKey(error)) return 'The AI provider rejected this API key. Check the key and its permissions.'
  if (statusCode === 404) return 'The AI provider has no such model or address. Check the model name.'
  if (statusCode === 429)
    return 'You have used up your quota with the AI provider. Wait a moment or check your account balance.'
  if (statusCode >= 500) return 'The AI provider is having problems. Try again later.'
  return `The AI provider rejected the request: ${error.message.slice(0, MAX_DETAIL)}`
}

/** Tells the user what to do next. Null means the failure did not come from the AI. */
export function failureMessage(error: unknown): string | null {
  if (RetryError.isInstance(error)) return failureMessage(error.lastError)
  if (APICallError.isInstance(error)) return callFailure(error)
  if (error instanceof UngroundedError)
    return 'The AI cited things that are not in the evidence, so its answer is not shown. Try again or use a stronger model.'
  if (NoObjectGeneratedError.isInstance(error))
    return 'This model did not answer in the required format. Use a model that supports structured output.'
  if (NoOutputGeneratedError.isInstance(error))
    return 'The model gave no answer. Try again or use another model.'
  if (error instanceof DOMException && error.name === 'TimeoutError')
    return 'The AI took too long. Try again or use a faster model.'
  return null
}
