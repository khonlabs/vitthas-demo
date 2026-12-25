import { afterAll, describe, expect, test } from 'bun:test'
import { layerOf, traceJob, traceService } from '../src'
import { recordSpans } from './recorder'

const recorder = recordSpans({ tenant: 'guard', validateCart: 'middleware' })
afterAll(recorder.stop)

const names = async (run: () => unknown) => (await recorder.inRequest(run)).map((span) => span.name)
const slow = () => Bun.sleep(3)

class Repository {
  async load() {
    await slow()
    return this.constructor.name
  }
}
class Orders extends Repository {
  #tax = 7
  static async open() {
    await slow()
    return new Orders()
  }
  get total() {
    throw new Error('getters must not be read while wrapping')
  }
  async price() {
    await slow()
    return this.#tax
  }
  quick() {
    return 1
  }
  async nested() {
    return this.load()
  }
}
class Untouched extends Repository {}
traceService(Orders)

describe('traceService', () => {
  test('times static methods, own methods and inherited ones without changing return values', async () => {
    const seen = await names(async () => {
      const orders = await Orders.open()
      expect(await orders.price()).toBe(7)
      expect(await orders.load()).toBe('Orders')
    })
    expect(seen).toEqual(['Orders.open', 'Orders.price', 'Orders.load'])
  })

  test('another class with the same parent is not measured', async () => {
    expect(await names(() => new Untouched().load())).toEqual([])
  })

  test('a method that ends at once is not sent, unless slow work inside needs to show who called it', async () => {
    const orders = new Orders()
    expect(await names(() => orders.quick())).toEqual([])
    const [inner, outer] = await recorder.inRequest(() => orders.nested())
    expect([outer!.name, inner!.name]).toEqual(['Orders.nested', 'Orders.load'])
    expect(inner!.parentSpanContext?.spanId).toBe(outer!.spanContext().spanId)
  })

  test('a method that ends at once but fails is sent, and the caller gets the same error', async () => {
    const error = new Error('down')
    const stock = traceService(
      {
        check() {
          throw error
        },
      },
      'stock',
    )
    expect(await names(() => expect(() => stock.check()).toThrow(error))).toEqual(['stock.check'])
  })

  test('a Promise that a library has extended stays the same object', async () => {
    const query = Object.assign(slow(), { cancel: () => 'cancelled' })
    const db = traceService({ find: () => query }, 'db')
    await recorder.inRequest(async () => {
      expect(db.find().cancel()).toBe('cancelled')
      await query
    })
  })

  test('outside a request, methods work normally without being measured', async () => {
    expect(await new Orders().price()).toBe(7)
  })
})

test('every background job is its own trace, even when started from a request', async () => {
  const send = traceJob('receipts', async (id: number) => {
    await new Orders().price()
    return id
  })
  const spans = await recorder.inRequest(async () => expect(await send(5)).toBe(5))
  const job = spans.find((span) => span.name === 'receipts')!
  const price = spans.find((span) => span.name === 'Orders.price')!
  expect(job.parentSpanContext).toBeUndefined()
  expect(price.spanContext().traceId).toBe(job.spanContext().traceId)
})

test('the layer of a function comes from its name and can be corrected with the layers option', () => {
  const guess = (name: string) => layerOf(name, 'middleware')
  expect(['requireUser', 'jwtAuth', 'isAdmin'].map(guess)).toEqual(['guard', 'guard', 'guard'])
  expect(['validateBody', 'jsonParser'].map(guess)).toEqual(['pipe', 'pipe'])
  expect(['cors', 'issue', 'canvas', 'logger'].map(guess)).toEqual(Array(4).fill('middleware'))
  expect(['tenant', 'validateCart'].map(guess)).toEqual(['guard', 'middleware'])
})
