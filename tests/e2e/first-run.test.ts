import { afterAll, beforeAll, expect, test } from 'bun:test'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type Browser, chromium, type Page } from 'playwright'

/*
 * ติดตั้งจากศูนย์ด้วย Docker Compose แล้วทำตามหน้าจอเหมือนผู้ใช้ใหม่ทุกขั้น
 * ใช้ชื่อโปรเจกต์และ port ของตัวเอง จึงรันพร้อมกับระบบที่เปิดอยู่ได้โดยไม่แตะข้อมูลเดิม
 */

const ROOT = join(import.meta.dir, '../..')
const WEB = 'http://localhost:3910'
const INGEST = 'http://localhost:4910'
const APP_PORT = '4911'
const OWNER = { name: 'Dev', email: 'dev@example.com', password: 'correct-horse-battery' }

const compose = async (...args: string[]) => {
  const run = Bun.spawn(['docker', 'compose', '--project-name', 'vitthas-e2e', ...args], {
    cwd: ROOT,
    env: { ...process.env, WEB_PORT: new URL(WEB).port, INGEST_PORT: new URL(INGEST).port },
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const [code, stderr] = await Promise.all([run.exited, new Response(run.stderr).text()])
  if (code !== 0) throw new Error(`docker compose ${args.join(' ')} ไม่สำเร็จ\n${stderr}`)
}
const start = () => compose('up', '--detach', '--wait', 'web', 'ingest', 'worker')

/** แอปใช้เวลาเปิดไม่กี่วินาที ระหว่างนั้นยังต่อไม่ได้ */
async function callWhenReady(path: string) {
  for (const deadline = Date.now() + 20_000; Date.now() < deadline; await Bun.sleep(200)) {
    const response = await fetch(`http://localhost:${APP_PORT}${path}`).catch(() => null)
    if (response) return response
  }
  throw new Error('แอปทดสอบเปิดไม่สำเร็จ')
}

let browser: Browser
let page: Page
let app: Bun.Subprocess | undefined

beforeAll(async () => {
  await compose('down', '--volumes')
  const [launched] = await Promise.all([chromium.launch(), start()])
  browser = launched
  page = await browser.newPage()
  page.setDefaultTimeout(20_000)
}, 180_000)

afterAll(async () => {
  // SDK ของ OpenTelemetry ดัก SIGTERM ไว้โดยไม่ปิด process
  app?.kill('SIGKILL')
  await browser?.close()
  await compose('down', '--volumes')
}, 60_000)

test('คนแรกที่เปิดระบบสร้างบัญชีเจ้าของ แล้วไปสร้างโปรเจกต์ต่อทันที', async () => {
  await page.goto(WEB)
  await page.getByRole('heading', { name: 'สร้างบัญชีเจ้าของ' }).waitFor()
  await page.waitForLoadState('networkidle')
  await page.getByLabel('ชื่อ').fill(OWNER.name)
  await page.getByLabel('อีเมล').fill(OWNER.email)
  await page.getByLabel('รหัสผ่าน').fill(OWNER.password)
  await page.getByRole('button', { name: 'สร้างบัญชี' }).click()

  await page.getByRole('heading', { name: 'สร้างโปรเจกต์แรก' }).waitFor()
  await page.getByLabel('ชื่อโปรเจกต์').fill('Shop')
  await page.getByRole('button', { name: 'สร้างโปรเจกต์' }).click()
  await page.getByText('กำลังรอ trace แรก').waitFor()
})

test('แอป Express ที่ใช้ค่าจากหน้าจอตรง ๆ ส่ง trace มาถึง และหน้าจอพาไปดูเอง', async () => {
  const env = await page.getByRole('figure', { name: '.env' }).locator('pre').innerText()
  expect(env).toContain(`OTEL_EXPORTER_OTLP_ENDPOINT=${INGEST}`)
  const envFile = join(await mkdtemp(join(tmpdir(), 'vitthas-e2e-')), '.env')
  await writeFile(envFile, env)

  const command = await page.getByRole('figure', { name: 'Terminal' }).locator('pre').innerText()
  const [, preload] = /--require (\S+)/.exec(command) ?? []
  app = Bun.spawn(['node', `--env-file=${envFile}`, '--require', preload!, 'express-app.cjs'], {
    cwd: import.meta.dir,
    env: { PATH: process.env.PATH, PORT: APP_PORT },
  })
  expect((await callWhenReady('/orders/1')).status).toBe(200)
  await page.getByText('ได้รับ trace แรกแล้ว').waitFor()
  await page.getByRole('link', { name: 'เปิดดู trace นี้' }).click()
  await page.getByRole('heading', { name: 'GET /orders/:id', level: 1 }).waitFor()
  const steps = await page.getByRole('tree').innerText()
  expect(steps).toContain('middleware')
  expect(steps).toContain('handler')
  await page.getByRole('button', { name: 'Shop Express' }).waitFor()
})

test('คำขอที่ล้มเหลวบอกข้อผิดพลาดและบรรทัดในโค้ด', async () => {
  expect((await callWhenReady('/orders/0')).status).toBe(500)
  // รอให้ SDK ส่งและตัวรับประกอบ trace ให้ครบ
  await Bun.sleep(10_000)
  await page.goto(`${WEB}/requests?status=error`)
  await page.getByRole('link', { name: '/orders/:id' }).first().click()
  await page.getByRole('heading', { name: 'TypeError' }).waitFor()
  expect(await page.getByRole('complementary').innerText()).toContain('express-app.cjs')
})

test('ข้อผิดพลาดที่ปิดเรื่องไปแล้วเปิดใหม่เองเมื่อเกิดซ้ำ', async () => {
  await page.goto(`${WEB}/errors`)
  await page.waitForLoadState('networkidle')
  await page.getByRole('link', { name: 'TypeError' }).click()
  await page.getByRole('button', { name: 'ทำเครื่องหมายว่าแก้แล้ว' }).click()
  await page.getByText('TypeError: แก้แล้ว').waitFor()

  await callWhenReady('/orders/0')
  // รอ trace ครบแล้วรอ worker อีกหนึ่งรอบ
  await Bun.sleep(25_000)
  await page.goto(`${WEB}/errors`)
  await page.getByText('กลับมาเกิดซ้ำ').waitFor()
  await page.getByText('2 ครั้ง').waitFor()
})

test('ปิดแล้วเปิดทั้งระบบใหม่ ข้อมูลยังอยู่และไม่ต้องเข้าสู่ระบบซ้ำ', async () => {
  await compose('down')
  await start()
  await page.goto(`${WEB}/requests`)
  await page.getByText('3 คำขอ').waitFor()
})
