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
    throw new Error('getter ต้องไม่ถูกอ่านตอนครอบ')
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
  test('เก็บทั้ง static method, method ของตัวเอง และที่ได้จาก class แม่ โดยค่าที่คืนไม่เปลี่ยน', async () => {
    const seen = await names(async () => {
      const orders = await Orders.open()
      expect(await orders.price()).toBe(7)
      expect(await orders.load()).toBe('Orders')
    })
    expect(seen).toEqual(['Orders.open', 'Orders.price', 'Orders.load'])
  })

  test('class อื่นที่สืบทอดจากแม่เดียวกันไม่ถูกวัด', async () => {
    expect(await names(() => new Untouched().load())).toEqual([])
  })

  test('method ที่จบทันทีไม่ถูกส่ง แต่ถ้ามีงานช้าอยู่ข้างในต้องเห็นว่าใครเรียก', async () => {
    const orders = new Orders()
    expect(await names(() => orders.quick())).toEqual([])
    const [inner, outer] = await recorder.inRequest(() => orders.nested())
    expect([outer!.name, inner!.name]).toEqual(['Orders.nested', 'Orders.load'])
    expect(inner!.parentSpanContext?.spanId).toBe(outer!.spanContext().spanId)
  })

  test('method ที่จบทันทีแต่ล้มเหลวถูกส่ง และ error ตัวเดิมถึงผู้เรียก', async () => {
    const error = new Error('ล่ม')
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

  test('Promise ที่ library เพิ่มความสามารถไว้ยังเป็นตัวเดิม', async () => {
    const query = Object.assign(slow(), { cancel: () => 'cancelled' })
    const db = traceService({ find: () => query }, 'db')
    await recorder.inRequest(async () => {
      expect(db.find().cancel()).toBe('cancelled')
      await query
    })
  })

  test('นอกคำขอ method ทำงานตามปกติโดยไม่วัด', async () => {
    expect(await new Orders().price()).toBe(7)
  })
})

test('งานเบื้องหลังแต่ละครั้งเป็น trace ของตัวเอง แม้ถูกสั่งจากในคำขอ', async () => {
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

test('ชั้นของฟังก์ชันดูจากชื่อ และแก้ด้วยตัวเลือก layers ได้', () => {
  const guess = (name: string) => layerOf(name, 'middleware')
  expect(['requireUser', 'jwtAuth', 'isAdmin'].map(guess)).toEqual(['guard', 'guard', 'guard'])
  expect(['validateBody', 'jsonParser'].map(guess)).toEqual(['pipe', 'pipe'])
  expect(['cors', 'issue', 'canvas', 'logger'].map(guess)).toEqual(Array(4).fill('middleware'))
  expect(['tenant', 'validateCart'].map(guess)).toEqual(['guard', 'middleware'])
})
