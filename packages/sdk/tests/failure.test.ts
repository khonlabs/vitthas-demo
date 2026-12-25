import { afterAll, describe, expect, test } from 'bun:test'
import { startStep } from '../src/step'
import { recordSpans } from './recorder'

const recorder = recordSpans()
afterAll(recorder.stop)

/** span ของขั้นตอนหนึ่งที่ล้มเหลวด้วย `thrown` */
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

describe('error ที่แอปตั้งใจตอบผู้เรียก', () => {
  test.each([
    ['getStatus() ของ NestJS', Object.assign(new Error('no'), { getStatus: () => 403 })],
    ['statusCode', Object.assign(new Error('no'), { statusCode: 404 })],
    ['status', Object.assign(new Error('no'), { status: 422 })],
  ])('%s ที่เป็น 4xx บอกแค่ชนิด ไม่นับเป็นข้อผิดพลาด', async (_, error) => {
    expect(await failWith(error)).toEqual({
      failed: false,
      message: undefined,
      type: 'Error',
      exceptions: [],
    })
  })

  test('สถานะ 5xx เป็นข้อผิดพลาด', async () => {
    const { failed, exceptions } = await failWith(Object.assign(new Error('ล่ม'), { statusCode: 503 }))
    expect(failed).toBe(true)
    expect(exceptions).toHaveLength(1)
  })

  test('404 จากบริการอื่นไม่ใช่คำตอบของคำขอนี้', async () => {
    const fromClient = Object.assign(new Error('Request failed with status code 404'), {
      status: 404,
      config: {},
    })
    expect((await failWith(fromClient)).failed).toBe(true)
  })

  test('รหัสตัวเลขของ library ไม่ใช่สถานะ HTTP', async () => {
    const writeConflict = Object.assign(new Error('WriteConflict'), { code: 412 })
    expect((await failWith(writeConflict)).failed).toBe(true)
  })

  test('object ที่มี code แบบ status(404) ของ Elysia ไม่นับเป็นข้อผิดพลาด', async () => {
    expect(await failWith({ code: 404, response: 'ไม่พบ' })).toMatchObject({ failed: false, type: '404' })
  })
})

describe('ข้อผิดพลาดที่บันทึก', () => {
  test('ใช้ต้นเหตุที่ลึกที่สุด และต่อ stack จนถึงโค้ดของแอป', async () => {
    const cause = Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED', stack: undefined })
    const { message, exceptions } = await failWith(new TypeError('fetch failed', { cause }))
    expect(message).toBe('connect ECONNREFUSED')
    expect(exceptions[0]).toMatchObject({
      'exception.type': 'ECONNREFUSED',
      'exception.message': 'connect ECONNREFUSED',
    })
    expect(exceptions[0]!['exception.stacktrace']).toContain('failure.test.ts')
  })

  test('cause ที่วนกลับมาหาตัวเองไม่ทำให้ค้าง', async () => {
    const error = new Error('loop')
    error.cause = error
    expect((await failWith(error)).message).toBe('loop')
  })

  test('class ที่ไม่ได้ตั้ง name ใช้ชื่อ class', async () => {
    class PaymentDeclined extends Error {}
    expect((await failWith(new PaymentDeclined('no'))).type).toBe('PaymentDeclined')
  })

  test('object ที่ไม่รู้จักบอกได้แค่ว่าล้มเหลว ไม่ส่งเนื้อหาข้างใน', async () => {
    const result = await failWith({ password: 'secret' })
    expect(result.failed).toBe(true)
    expect(JSON.stringify(result)).not.toContain('secret')
  })

  test('error ตัวเดียวที่ลอยผ่านหลายขั้นตอนถูกบันทึกครั้งเดียวต่อ trace', async () => {
    const error = new Error('ล่ม')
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
