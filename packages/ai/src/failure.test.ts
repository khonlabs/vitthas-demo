import { afterAll, expect, test } from 'bun:test'
import { startAiServer } from '@vitthas/testing'
import { APICallError } from 'ai'
import { failureMessage } from './failure'
import { checkConnection } from './model'

/** ตอบตามสถานะที่อยู่ในชื่อโมเดล ชื่ออื่นตอบตามชื่อนั้น */
const server = startAiServer(({ model }) =>
  Number(model)
    ? Response.json({ error: { message: 'invalid temperature' } }, { status: Number(model) })
    : JSON.parse(model),
)
afterAll(() => server.stop())

const connect = (model: string, baseUrl = server.baseUrl) =>
  checkConnection({ provider: 'compatible', model, baseUrl, apiKey: 'secret' })

const failureOf = async (attempt: Promise<unknown>) =>
  failureMessage(
    await attempt.then(
      () => null,
      (error) => error,
    ),
  )

test('โมเดลที่ตอบตามรูปแบบถือว่าเชื่อมต่อได้', async () => {
  expect(await connect('{"ready":true}')).toBe(true)
})

test.each([
  ['401', 'ไม่รับ API key'],
  ['403', 'ไม่รับ API key'],
  ['404', 'ตรวจชื่อโมเดล'],
  ['429', 'โควตา'],
  ['503', 'ขัดข้อง'],
  ['400', 'invalid temperature'],
  ['{"answer":1}', 'structured output'],
])('ผู้ให้บริการตอบ %s แล้วบอกว่า %s', async (model, message) => {
  expect(await failureOf(connect(model))).toContain(message)
})

test('ไม่มีเซิร์ฟเวอร์ที่ที่อยู่นั้นบอกให้ตรวจที่อยู่', async () => {
  expect(await failureOf(connect('any', 'http://127.0.0.1:1/v1'))).toContain('ตรวจที่อยู่')
})

test('key ของ Google ที่ผิดได้คำแนะนำเดียวกับผู้ให้บริการอื่น', () => {
  const error = new APICallError({
    message: 'API key not valid. Please pass a valid API key.',
    url: 'https://generativelanguage.googleapis.com',
    requestBodyValues: {},
    statusCode: 400,
    responseBody: '{"error":{"details":[{"reason":"API_KEY_INVALID"}]}}',
  })
  expect(failureMessage(error)).toContain('ไม่รับ API key')
})

test('ความผิดพลาดของระบบเองไม่ถูกบอกว่าเป็นเพราะ AI', () => {
  expect(failureMessage(new Error('connection to PostgreSQL lost'))).toBeNull()
})
