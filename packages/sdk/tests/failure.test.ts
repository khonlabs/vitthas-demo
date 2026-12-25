import { afterAll, describe, expect, test } from 'bun:test'
import { startStep } from '../src/step'
import { recordSpans } from './recorder'

const recorder = recordSpans()
afterAll(recorder.stop)

/** The span of a step that failed with `thrown` */
async function failWith(thrown: unknown) {
  const [span] = await recorder.inRequest(() =>
    startStep({ name: 'step', layer: 'handler', native: 'test' })!.end(thrown),
  )
  return {
    failed: span!.status.code === 2,
    message: span!.status.message,
    type: span!.attributes['error.type'],
    exceptions: span!.events.map(({ attributes }) => attributes!),
  }
}

describe('errors the app sends to the caller on purpose', () => {
  test.each([
    ['getStatus() in NestJS', Object.assign(new Error('no'), { getStatus: () => 403 })],
    ['statusCode', Object.assign(new Error('no'), { statusCode: 404 })],
    ['status', Object.assign(new Error('no'), { status: 422 })],
  ])('%s with a 4xx status reports only the type and is not an error', async (_, error) => {
    expect(await failWith(error)).toEqual({
      failed: false,
      message: undefined,
      type: 'Error',
      exceptions: [],
    })
  })

  test('a 5xx status is an error', async () => {
    const { failed, exceptions } = await failWith(Object.assign(new Error('down'), { statusCode: 503 }))
    expect(failed).toBe(true)
    expect(exceptions).toHaveLength(1)
  })

  test('a 404 from another service is not the answer to this request', async () => {
    const fromClient = Object.assign(new Error('Request failed with status code 404'), {
      status: 404,
      config: {},
    })
    expect((await failWith(fromClient)).failed).toBe(true)
  })

  test('a numeric library code is not an HTTP status', async () => {
    const writeConflict = Object.assign(new Error('WriteConflict'), { code: 412 })
    expect((await failWith(writeConflict)).failed).toBe(true)
  })

  test('an object with a code, like status(404) in Elysia, is not an error', async () => {
    expect(await failWith({ code: 404, response: 'Not found' })).toMatchObject({ failed: false, type: '404' })
  })
})

describe('recorded errors', () => {
  test('uses the deepest cause and continues the stack to the app code', async () => {
    const cause = Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED', stack: undefined })
    const { message, exceptions } = await failWith(new TypeError('fetch failed', { cause }))
    expect(message).toBe('connect ECONNREFUSED')
    expect(exceptions[0]).toMatchObject({
      'exception.type': 'ECONNREFUSED',
      'exception.message': 'connect ECONNREFUSED',
    })
    expect(exceptions[0]!['exception.stacktrace']).toContain('failure.test.ts')
  })

  test('a cause that leads back to itself does not hang', async () => {
    const error = new Error('loop')
    error.cause = error
    expect((await failWith(error)).message).toBe('loop')
  })

  test('a class that does not set name uses the class name', async () => {
    class PaymentDeclined extends Error {}
    expect((await failWith(new PaymentDeclined('no'))).type).toBe('PaymentDeclined')
  })

  test('an unknown object only reports that it failed, without its content', async () => {
    const result = await failWith({ password: 'secret' })
    expect(result.failed).toBe(true)
    expect(JSON.stringify(result)).not.toContain('secret')
  })

  const failing = () => {
    throw new Error('not yours to read')
  }
  test.each([
    ['a stack that is not text', Object.assign(new Error('odd'), { stack: ['frame'] })],
    ['a stack that throws', Object.defineProperty(new Error('odd'), 'stack', { get: failing })],
    ['a cause that throws', Object.defineProperty(new Error('odd'), 'cause', { get: failing })],
    ['a status that throws', Object.defineProperty(new Error('odd'), 'status', { get: failing })],
    ['getStatus() that wants arguments', Object.assign(new Error('odd'), { getStatus: failing })],
    ['no constructor', Object.assign(new Error('odd'), { constructor: undefined })],
  ])('the app keeps its own error when that has %s', async (_, error) => {
    const { failed, message, exceptions } = await failWith(error)
    expect({ failed, message, count: exceptions.length }).toEqual({ failed: true, message: 'odd', count: 1 })
  })

  test('the app keeps an error that refuses every question', async () => {
    const closed = new Proxy({}, { get: failing, has: failing })
    expect((await failWith(closed)).failed).toBe(true)
  })

  test('one error passing through several steps is recorded once per trace', async () => {
    const error = new Error('down')
    const failTwice = () =>
      recorder.inRequest(() => {
        for (const name of ['inner', 'outer'])
          startStep({ name, layer: 'handler', native: 'test' })!.end(error)
      })
    const first = await failTwice()
    expect(first.map((span) => span.events.length)).toEqual([1, 0])
    expect(first.every((span) => span.status.code === 2)).toBe(true)
    expect((await failTwice()).map((span) => span.events.length)).toEqual([1, 0])
  })
})
