import { afterAll, describe, expect, test } from 'bun:test'
import { context, createContextKey } from '@opentelemetry/api'
import { layerOf, traceJob, traceService } from '../src'
import { recordSpans } from './recorder'
import * as recorderModule from './recorder'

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
  async repeat(rounds: number): Promise<void> {
    await (rounds > 1 ? this.repeat(rounds - 1) : slow())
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

  test('a loop that calls itself is traced 100 rounds deep, so an endless one does not fill the memory', async () => {
    expect(await names(() => new Orders().repeat(300))).toHaveLength(100)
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

  test('an error still says who called the function that failed', async () => {
    const repository = traceService(
      {
        async find() {
          await slow()
          throw new Error('no such order')
        },
      },
      'repository',
    )
    const service = traceService(
      {
        async findOrder() {
          return await repository.find()
        },
      },
      'service',
    )
    async function showOrder() {
      return await service.findOrder()
    }
    let stack = ''
    await recorder.inRequest(() => showOrder().catch((error: Error) => (stack = error.stack!)))
    const callers = ['find', 'findOrder', 'showOrder'].map((name) =>
      stack.search(RegExp(`at (async )?${name} `)),
    )
    expect(callers).not.toContain(-1)
    expect(callers).toEqual(callers.toSorted((a, b) => a - b))
  })

  test('a Promise that a library has extended stays the same object', async () => {
    const query = Object.assign(slow(), { cancel: () => 'cancelled' })
    const db = traceService({ find: () => query }, 'db')
    await recorder.inRequest(async () => {
      expect(db.find().cancel()).toBe('cancelled')
      await query
    })
  })

  test('a query that nobody waits for is not run, and one that the app waits for is measured', async () => {
    const run: string[] = []
    /** The way postgres.js and `Bun.sql` work: the query starts when someone waits for it */
    class Query extends Promise<string> {
      readonly #answer: (rows: string) => void
      readonly #sql: string
      static override get [Symbol.species]() {
        return Promise
      }
      constructor(sql: string) {
        let answer = (_: string) => {}
        super((resolve) => {
          answer = resolve
        })
        this.#answer = answer
        this.#sql = sql
      }
      // eslint-disable-next-line unicorn/no-thenable -- the libraries do this too
      override then<A, B>(...listeners: Parameters<Promise<string>['then']>) {
        run.push(this.#sql)
        setTimeout(() => this.#answer('rows'), 3)
        return super.then(...listeners) as Promise<A | B>
      }
    }
    const orders = traceService(
      { onlyPaid: () => new Query('paid = true'), list: () => new Query('select * from orders') },
      'orders',
    )
    const seen = await names(async () => {
      void orders.onlyPaid()
      expect(await orders.list()).toBe('rows')
    })
    expect(run).toEqual(['select * from orders'])
    expect(seen).toEqual(['orders.list'])
  })

  test('an object that cannot be changed works as before, without being measured', () => {
    const frozen = Object.freeze({ total: () => 1 })
    expect(traceService(frozen, 'frozen').total()).toBe(1)
    expect(traceService(recorderModule, 'module').recordSpans).toBeFunction()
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

test('a value that another library puts in the context reaches every step inside, and stays out of the others', async () => {
  const key = createContextKey('tenant')
  const orders = new Orders()
  const seen: unknown[] = []
  class Tenants {
    enter = () => context.with(context.active().setValue(key, 'a'), () => orders.nested().then(this.look))
    look = () => void seen.push(context.active().getValue(key))
  }
  const tenants = traceService(new Tenants(), 'tenants')
  const spans = await recorder.inRequest(async () => {
    await tenants.enter()
    tenants.look()
  })
  expect(seen).toEqual(['a', undefined])
  const [load, nested, enter] = spans
  expect([load!.name, nested!.name, enter!.name]).toEqual(['Orders.load', 'Orders.nested', 'tenants.enter'])
  expect(nested!.parentSpanContext?.spanId).toBe(enter!.spanContext().spanId)
})

test('the layer of a function comes from its name and can be corrected with the layers option', () => {
  const guess = (name: string) => layerOf(name, 'middleware')
  expect(['requireUser', 'jwtAuth', 'isAdmin'].map(guess)).toEqual(['guard', 'guard', 'guard'])
  expect(['validateBody', 'jsonParser'].map(guess)).toEqual(['pipe', 'pipe'])
  expect(['cors', 'issue', 'canvas', 'logger'].map(guess)).toEqual(Array(4).fill('middleware'))
  expect(['tenant', 'validateCart'].map(guess)).toEqual(['guard', 'middleware'])
})
