import { afterAll, beforeAll, expect, test } from 'bun:test'
import { cp, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type Browser, chromium, type Page } from 'playwright'
import { startAiServer } from '../../packages/testing/src/ai-server'

/*
 * ติดตั้งจากศูนย์ด้วย Docker Compose แล้วทำตามหน้าจอเหมือนผู้ใช้ใหม่ทุกขั้น
 * ใช้ชื่อโปรเจกต์และ port ของตัวเอง จึงรันพร้อมกับระบบที่เปิดอยู่ได้โดยไม่แตะข้อมูลเดิม
 */

/** Users have this one file and nothing else from the repository, so the test starts it in an empty folder */
const INSTALLATION = await mkdtemp(join(tmpdir(), 'vitthas-e2e-'))
await cp(join(import.meta.dir, '../../docker-compose.yml'), join(INSTALLATION, 'docker-compose.yml'))

const WEB = 'http://localhost:3910'
const INGEST = 'http://localhost:4910'
const OWNER = { name: 'Dev', email: 'dev@example.com', password: 'correct-horse-battery' }
const ORGANIZATION = 'Team'
const FRIEND = { name: 'Mali', email: 'mali@example.com', password: 'another-horse-battery' }

const compose = async (...args: string[]) => {
  const run = Bun.spawn(['docker', 'compose', '--project-name', 'vitthas-e2e', ...args], {
    cwd: INSTALLATION,
    env: { ...process.env, WEB_PORT: new URL(WEB).port, INGEST_PORT: new URL(INGEST).port },
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const [code, stdout, stderr] = await Promise.all([
    run.exited,
    new Response(run.stdout).text(),
    new Response(run.stderr).text(),
  ])
  if (code !== 0) throw new Error(`docker compose ${args.join(' ')} ไม่สำเร็จ\n${stderr}`)
  return stdout
}
const start = () => compose('up', '--detach', '--wait', 'web', 'ingest', 'worker')

const cited = (text: string) => ({ evidence: ['E1'], text })
/** โมเดลที่รันบนเครื่องของผู้ใช้ ตอบถูกหนึ่งข้อและแต่งขึ้นหนึ่งข้อ */
const ai = startAiServer(({ messages }) =>
  messages.at(-1)!.content.includes('ready')
    ? { ready: true }
    : {
        claims: [cited('แอปโยน `TypeError` ตอนอ่านคำสั่งซื้อ'), cited('เพราะ `redis-cache` ล่ม')],
        summary: cited('โค้ดอ่านค่าจากคำสั่งซื้อที่ไม่มีอยู่'),
        nextSteps: [cited('ตรวจว่าพบคำสั่งซื้อก่อนอ่านค่า')],
        unknowns: [],
      },
)

let browser: Browser
let page: Page
/** เปิดจากอีกเครื่อง จึงไม่มี cookie ร่วมกับ `page` */
let friend: Page
const running: Bun.Subprocess[] = []

type UserApp = {
  /** โฟลเดอร์ใน `apps/` */
  name: string
  port: number
  /** ตัวเลือกในหน้าเชื่อมต่อ */
  choice: string
  /** ไฟล์ที่หน้าจอบอกให้แก้ โค้ดจากหน้าจออยู่เหนือโค้ดเดิม */
  edits?: string
  /** หน้าจอไม่ได้บอกเมื่อเป็นคำสั่งเดิมของแอป */
  launch?: string
}

const ELYSIA: UserApp = {
  name: 'elysia',
  port: 4911,
  choice: 'Elysia',
  edits: 'src/index.ts',
  launch: 'bun src/index.ts',
}
const OTHERS: [string, UserApp, string[]][] = [
  [
    'NestJS',
    { name: 'nestjs', port: 4912, choice: 'NestJS', edits: 'src/app.module.ts', launch: 'bun src/main.ts' },
    ['AuthGuard', 'ParseIntPipe param id', 'OrdersController.find', 'OrdersService.find'],
  ],
  ['Express', { name: 'express', port: 4913, choice: 'อื่น ๆ' }, ['requireUser', '/orders/:id']],
]

const codeOf = (title: string) => page.getByRole('figure', { name: title }).locator('pre').innerText()

/** ทำตามหน้าเชื่อมต่อกับแอปที่ยังไม่รู้จัก Vitthas ใช้ข้อความบนหน้าจอเท่านั้น จึงรู้ทันทีเมื่อหน้าจอบอกผิด */
async function followGuide({ name, port, choice, edits, launch }: UserApp) {
  const directory = await mkdtemp(join(tmpdir(), `vitthas-e2e-${name}-`))
  await cp(join(import.meta.dir, 'apps', name), directory, { recursive: true })
  await page.getByRole('button', { name: choice, exact: true }).click()
  const env = await codeOf('.env')
  expect(env).toContain(`OTEL_EXPORTER_OTLP_ENDPOINT=${INGEST}`)
  await Bun.write(join(directory, '.env'), env.replace('my-api', name).replace('vt_YOUR_API_KEY', apiKey))
  if (edits) {
    const file = Bun.file(join(directory, edits))
    const existing = (await file.exists()) ? await file.text() : ''
    await file.write(`${await codeOf(edits)}\n${existing}`)
  }

  const run = (command: string) =>
    Bun.spawn(command.split(' '), {
      cwd: directory,
      // Bun ของเทสต์อ่าน `.env` ไว้แล้ว แอปต้องได้ค่าจากไฟล์ของตัวเองเท่านั้น
      env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(port) },
      stdout: 'ignore',
      stderr: 'inherit',
    })
  const [install, lastCommand] = (await codeOf('Terminal')).split('\n')
  expect(await run(install!).exited).toBe(0)
  running.push(run(launch ?? lastCommand!))
}

/** แอปใช้เวลาเปิดไม่กี่วินาที ระหว่างนั้นยังต่อไม่ได้ */
async function callWhenReady({ port }: UserApp, path: string) {
  for (const deadline = Date.now() + 20_000; Date.now() < deadline; await Bun.sleep(200)) {
    const response = await fetch(`http://localhost:${port}${path}`).catch(() => null)
    if (response) return response
  }
  throw new Error('แอปทดสอบเปิดไม่สำเร็จ')
}

/** ตัวรับรอให้ trace ครบก่อนเขียน หน้าคำขอจึงยังว่างอยู่ไม่กี่วินาที */
async function openLatestTrace({ name }: UserApp, status = 'all') {
  const link = page.getByRole('link', { name: '/orders/:id' }).first()
  for (const deadline = Date.now() + 20_000; Date.now() < deadline; ) {
    await page.goto(`${WEB}/requests?service=${name}&status=${status}`)
    const found = await link.waitFor({ timeout: 2_000 }).then(
      () => true,
      () => false,
    )
    if (found) return link.click()
  }
  throw new Error(`ไม่มี trace จาก ${name}`)
}

/** key แสดงครั้งเดียวตอนสร้างโปรเจกต์ หน้าการเชื่อมต่อจึงมีแค่ที่ว่างให้ใส่เอง */
let apiKey: string

beforeAll(async () => {
  await compose('down', '--volumes')
  const [launched] = await Promise.all([chromium.launch(), start()])
  browser = launched
  ;[page, friend] = await Promise.all([browser.newPage(), browser.newPage()])
  page.setDefaultTimeout(20_000)
  friend.setDefaultTimeout(20_000)
}, 180_000)

afterAll(async () => {
  // SDK มาตรฐานของ OpenTelemetry ดัก SIGTERM ไว้โดยไม่ปิด process
  for (const app of running) app.kill('SIGKILL')
  ai.stop()
  await browser?.close()
  await compose('down', '--volumes')
}, 60_000)

test('คนแรกที่เปิดระบบตั้งบัญชีและองค์กรในหน้าเดียว แล้วไปสร้างโปรเจกต์ต่อทันที', async () => {
  await page.goto(WEB)
  await page.getByRole('heading', { name: 'เริ่มใช้งาน Vitthas' }).waitFor()
  await page.waitForLoadState('networkidle')
  await page.getByLabel('ชื่อ', { exact: true }).fill(OWNER.name)
  await page.getByLabel('อีเมล').fill(OWNER.email)
  await page.getByLabel('รหัสผ่าน').fill(OWNER.password)
  await page.getByLabel('ชื่อองค์กร').fill(ORGANIZATION)
  await page.getByRole('button', { name: 'เริ่มใช้งาน' }).click()

  await page.getByRole('heading', { name: 'สร้างโปรเจกต์แรก' }).waitFor()
  await page.getByLabel('ชื่อโปรเจกต์').fill('Shop')
  await page.getByRole('button', { name: 'สร้างโปรเจกต์' }).click()
  await page.getByText('กำลังรอ trace แรก').waitFor()
})

test('แอป Elysia ที่ทำตามหน้าจอส่ง trace มาถึง และหน้าจอพาไปดูเอง', async () => {
  apiKey = /x-vitthas-key=(\S+)/.exec(await codeOf('.env'))![1]!
  await followGuide(ELYSIA)
  expect((await callWhenReady(ELYSIA, '/orders/1')).status).toBe(200)

  await page.getByText('ได้รับ trace แรกแล้ว').waitFor()
  await page.getByRole('link', { name: 'เปิดดู trace นี้' }).click()
  await page.getByRole('heading', { name: 'GET /orders/:id', level: 1 }).waitFor()
  const steps = await page.getByRole('tree').innerText()
  expect(steps).toContain('requireUser')
  expect(steps).toContain('handler')
  await page.getByRole('button', { name: `Shop ${ORGANIZATION}` }).click()
  await page.getByRole('menuitemradio', { name: 'Shop Elysia' }).waitFor()
  await page.keyboard.press('Escape')
})

test('คำขอที่ล้มเหลวบอกข้อผิดพลาดและบรรทัดในโค้ด', async () => {
  expect((await callWhenReady(ELYSIA, '/orders/0')).status).toBe(500)
  await openLatestTrace(ELYSIA, 'error')
  await page.getByRole('heading', { name: 'TypeError' }).waitFor()
  expect(await page.getByRole('complementary').innerText()).toContain('src/index.ts')
})

test('ตั้งกฎจากหน้าจอแล้วปลายทางบนเครื่องเดียวกันได้รับการแจ้งเตือนจริง', async () => {
  const received: { test: boolean; errors: { title: string }[] }[] = []
  await using receiver = Bun.serve({
    port: 4920,
    async fetch(request) {
      received.push((await request.json()) as (typeof received)[number])
      return new Response()
    },
  })
  await page.goto(`${WEB}/alerts`)
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'สร้างกฎ' }).click()
  const form = page.getByRole('dialog')
  await form.getByLabel('ชื่อกฎ').fill('มีข้อผิดพลาดใหม่')
  await form.getByRole('button', { name: 'ข้อผิดพลาดใหม่', exact: true }).click()
  await form.getByLabel('Webhook URL').fill(`http://host.docker.internal:${receiver.port}`)
  await form.getByRole('button', { name: 'ส่งทดสอบ' }).click()
  await form.getByText('ส่งแล้ว').waitFor()
  expect(received).toMatchObject([{ test: true }])

  await form.getByRole('button', { name: 'สร้างกฎ' }).click()
  // หน้าจอรู้ผลเองโดยไม่ต้องเปิดใหม่ รอ worker ประเมินหนึ่งรอบแล้วรอหน้าจอรีเฟรชอีกหนึ่งรอบ
  await page
    .getByRole('article')
    .getByText(/^แจ้งเตือนล่าสุด/)
    .waitFor({ timeout: 75_000 })
  expect(received).toHaveLength(2)
  expect(received[1]).toMatchObject({
    test: false,
    errors: [{ title: expect.stringContaining('TypeError') }],
  })
}, 90_000)

test.each(OTHERS)('แอป %s ต่อเพิ่มจากหน้าการเชื่อมต่อ แล้วเห็นขั้นตอนของตัวเอง', async (_, app, steps) => {
  await page.goto(`${WEB}/connect`)
  await page.waitForLoadState('networkidle')
  await followGuide(app)
  expect((await callWhenReady(app, '/orders/1')).status).toBe(200)
  await openLatestTrace(app)
  const tree = page.getByRole('tree')
  await tree.waitFor()
  const seen = await tree.innerText()
  for (const step of steps) expect(seen).toContain(step)
})

test('AI บนเครื่องเดียวกันอธิบายข้อผิดพลาด ทุกข้อกดดูหลักฐานได้ และข้อที่แต่งขึ้นไม่แสดง', async () => {
  await page.goto(`${WEB}/settings/ai`)
  await page.waitForLoadState('networkidle')
  await page.getByLabel('ผู้ให้บริการ').click()
  await page.getByRole('option', { name: 'โมเดลที่รันเอง' }).click()
  const address = page.getByLabel('ที่อยู่ของเซิร์ฟเวอร์')
  // หน้าจอแนะนำที่อยู่ของ Ollama บนเครื่องเดียวกัน เทสต์เปลี่ยนแค่ port
  await address.fill((await address.inputValue()).replace('11434', new URL(ai.baseUrl).port))
  await page.getByLabel('โมเดล').fill('demo')
  await page.getByRole('button', { name: 'ลองเชื่อมต่อแล้วบันทึก' }).click()
  await page.getByText('เชื่อมต่ออยู่').waitFor()

  await page.goto(`${WEB}/errors`)
  await page.waitForLoadState('networkidle')
  await page.getByRole('link', { name: 'TypeError' }).click()
  await page.getByRole('button', { name: 'อธิบายปัญหานี้' }).click()
  await page.getByText('ตอนอ่านคำสั่งซื้อ').waitFor()
  expect(await page.getByText('redis-cache').count()).toBe(0)

  await page.getByRole('button', { name: 'หลักฐาน TypeError' }).first().click()
  await page.getByRole('dialog').getByText('src/index.ts').waitFor()
  await page.keyboard.press('Escape')
})

test('ข้อผิดพลาดที่ปิดเรื่องไปแล้วเปิดใหม่เองเมื่อเกิดซ้ำ', async () => {
  await page.goto(`${WEB}/errors`)
  await page.waitForLoadState('networkidle')
  await page.getByRole('link', { name: 'TypeError' }).click()
  await page.getByRole('button', { name: 'ทำเครื่องหมายว่าแก้แล้ว' }).click()
  await page.getByText('TypeError: แก้แล้ว').waitFor()

  await callWhenReady(ELYSIA, '/orders/0')
  // รอ trace ครบแล้วรอ worker อีกหนึ่งรอบ
  await Bun.sleep(25_000)
  await page.goto(`${WEB}/errors`)
  await page.getByText('กลับมาเกิดซ้ำ').waitFor()
  await page.getByText('2 ครั้ง').waitFor()
})

test('เพิ่มอีเมลแล้วจึงคัดลอกลิงก์ได้ เพื่อนเปิดลิงก์ สร้างบัญชี แล้วเห็นโปรเจกต์ขององค์กร', async () => {
  await page.goto(`${WEB}/settings/members`)
  await page.waitForLoadState('networkidle')
  const copy = page.getByRole('button', { name: `คัดลอกลิงก์เชิญของ ${FRIEND.email}` })
  expect(await copy.count()).toBe(0)
  await page.getByLabel('อีเมลของคนที่จะเชิญ').fill(FRIEND.email)
  await page.getByRole('button', { name: 'เพิ่มอีเมล' }).click()
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await copy.click()
  const link = await page.evaluate(() => navigator.clipboard.readText())

  await friend.goto(link)
  await friend.waitForLoadState('networkidle')
  await friend.getByRole('heading', { name: `${OWNER.name} ชวนคุณเข้า ${ORGANIZATION}` }).waitFor()
  await friend.getByLabel('ชื่อ', { exact: true }).fill(FRIEND.name)
  await friend.getByLabel('รหัสผ่าน').fill(FRIEND.password)
  await friend.getByRole('button', { name: 'สร้างบัญชีและเข้าร่วม' }).click()
  await friend.getByRole('button', { name: `Shop ${ORGANIZATION}` }).waitFor()
})

test('องค์กรใหม่ลองกับข้อมูลตัวอย่างได้ทันที คนนอกองค์กรไม่เห็น และลบออกได้', async () => {
  await friend.goto(`${WEB}/organizations/new`)
  await friend.waitForLoadState('networkidle')
  await friend.getByLabel('ชื่อองค์กร').fill('Mali Studio')
  await friend.getByRole('button', { name: 'สร้างองค์กร' }).click()
  await friend.getByRole('button', { name: 'ลองกับข้อมูลตัวอย่าง' }).click()
  const banner = friend.getByRole('complementary', { name: 'ข้อมูลตัวอย่าง' })
  await banner.waitFor({ timeout: 60_000 })
  await friend.getByRole('link', { name: 'ดู trace ตัวอย่าง' }).first().waitFor()

  const sample = new URL(friend.url()).searchParams.get('project')
  expect((await page.request.get(`${WEB}/api/projects/${sample}/overview?range=6h`)).status()).toBe(404)

  await banner.getByRole('button', { name: 'ลบ' }).click()
  await friend.getByRole('button', { name: 'ลบข้อมูลตัวอย่าง' }).click()
  await friend.getByRole('heading', { name: 'Mali Studio ยังไม่มีโปรเจกต์' }).waitFor()
}, 90_000)

test('ลืมรหัสผ่านแล้วตั้งใหม่ได้ด้วยคำสั่งบนเครื่องที่ติดตั้ง', async () => {
  const output = await compose('exec', '-T', 'web', 'bun', 'apps/web/dist/reset-password.js', FRIEND.email)
  const link = /http\S+/.exec(output)![0]
  expect(new URL(link).origin).toBe(WEB)
  await friend.goto(link)
  await friend.waitForLoadState('networkidle')
  await friend.getByLabel('รหัสผ่านใหม่').fill('brand-new-password')
  await friend.getByRole('button', { name: 'บันทึกและเข้าสู่ระบบ' }).click()
  await friend.getByRole('button', { name: `Shop ${ORGANIZATION}` }).waitFor()
})

test('ปิดแล้วเปิดทั้งระบบใหม่ ข้อมูลยังอยู่และไม่ต้องเข้าสู่ระบบซ้ำ', async () => {
  await compose('down')
  await start()
  await page.goto(`${WEB}/requests`)
  await page.getByText('5 คำขอ').waitFor()
})
