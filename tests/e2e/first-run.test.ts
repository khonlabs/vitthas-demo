import { afterAll, beforeAll, expect, test } from 'bun:test'
import { cp, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type Browser, chromium, type Page } from 'playwright'
import { startAiServer } from '../../packages/testing/src/ai-server'

/*
 * Installs from scratch with Docker Compose, then follows the screens like a new user.
 * It has its own project name and ports, so it can run next to a system that is already up without touching its data.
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
  if (code !== 0) throw new Error(`docker compose ${args.join(' ')} failed\n${stderr}`)
  return stdout
}
const start = () => compose('up', '--detach', '--wait', 'web', 'ingest', 'worker')

const cited = (text: string) => ({ evidence: ['E1'], text })
/** A model on the user's machine, with one correct answer and one made up */
const ai = startAiServer(({ messages }) =>
  messages.at(-1)!.content.includes('ready')
    ? { ready: true }
    : {
        claims: [
          cited('The app throws `TypeError` while reading the order'),
          cited('Because `redis-cache` is down'),
        ],
        summary: cited('The code reads a value from an order that does not exist'),
        nextSteps: [cited('Check that the order was found before reading it')],
        unknowns: [],
      },
)

let browser: Browser
let page: Page
/** Opened from another machine, so it shares no cookies with `page` */
let friend: Page
const running: Bun.Subprocess[] = []

type UserApp = {
  /** The folder in `apps/` */
  name: string
  port: number
  /** The option on the connect page */
  choice: string
  /** The file the page says to edit. The code from the page goes above the existing code. */
  edits?: string
  /** Not on the page when it is the app's usual command */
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
  [
    'Hono',
    { name: 'hono', port: 4914, choice: 'Hono', edits: 'src/index.ts', launch: 'bun src/index.ts' },
    ['requireUser', 'handler'],
  ],
  ['Express', { name: 'express', port: 4913, choice: 'Other' }, ['requireUser', '/orders/:id']],
]

const codeOf = (title: string) => page.getByRole('figure', { name: title }).locator('pre').innerText()

/** Follows the connect page with an app that doesn't know Vitthas. It only uses the text on the page, so a wrong instruction fails the test. */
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
      // Bun has loaded this test's own `.env`, but the app may only get values from its own file
      env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(port) },
      stdout: 'ignore',
      stderr: 'inherit',
    })
  const [install, lastCommand] = (await codeOf('Terminal')).split('\n')
  expect(await run(install!).exited).toBe(0)
  running.push(run(launch ?? lastCommand!))
}

/** An app takes a few seconds to start and refuses connections until then */
async function callWhenReady({ port }: UserApp, path: string) {
  for (const deadline = Date.now() + 20_000; Date.now() < deadline; await Bun.sleep(200)) {
    const response = await fetch(`http://localhost:${port}${path}`).catch(() => null)
    if (response) return response
  }
  throw new Error('The test app did not start')
}

/** The receiver waits for a trace to complete before writing it, so the requests page stays empty for a few seconds */
async function openLatestTrace({ name }: UserApp, status = 'all') {
  const link = page.getByRole('link', { name: '/orders/:id' }).first()
  for (const deadline = Date.now() + 20_000; Date.now() < deadline;) {
    await page.goto(`${WEB}/requests?service=${name}&status=${status}`)
    const found = await link.waitFor({ timeout: 2_000 }).then(
      () => true,
      () => false,
    )
    if (found) return link.click()
  }
  throw new Error(`No trace from ${name}`)
}

/** The key is shown once when the project is created, so the connect page only has a placeholder */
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
  // The standard OpenTelemetry SDK catches SIGTERM without ending the process
  for (const app of running) app.kill('SIGKILL')
  await ai.stop()
  await browser?.close()
  await compose('down', '--volumes')
}, 60_000)

test('the first person sets up an account and an organization on one page, then creates a project', async () => {
  await page.goto(WEB)
  await page.getByRole('heading', { name: 'Welcome to Vitthas' }).waitFor()
  await page.waitForLoadState('networkidle')
  await page.getByLabel('Name', { exact: true }).fill(OWNER.name)
  await page.getByLabel('Email').fill(OWNER.email)
  await page.getByLabel('Password').fill(OWNER.password)
  await page.getByLabel('Organization name').fill(ORGANIZATION)
  await page.getByRole('button', { name: 'Get started' }).click()

  await page.getByRole('heading', { name: 'Create your first project' }).waitFor()
  await page.getByLabel('Project name').fill('Shop')
  await page.getByRole('button', { name: 'Create project' }).click()
  await page.getByText('Waiting for the first trace').waitFor()
})

test('an Elysia app that follows the page sends a trace, and the page leads to it', async () => {
  apiKey = /x-vitthas-key=(\S+)/.exec(await codeOf('.env'))![1]!
  await followGuide(ELYSIA)
  expect((await callWhenReady(ELYSIA, '/orders/1')).status).toBe(200)

  await page.getByText('Your first trace is here').waitFor()
  await page.getByRole('link', { name: 'Open this trace' }).click()
  await page.getByRole('heading', { name: 'GET /orders/:id', level: 1 }).waitFor()
  const steps = await page.getByRole('tree').innerText()
  expect(steps).toContain('requireUser')
  expect(steps).toContain('handler')
  await page.getByRole('button', { name: `Shop ${ORGANIZATION}` }).click()
  await page.getByRole('menuitemradio', { name: 'Shop Elysia' }).waitFor()
  await page.keyboard.press('Escape')
})

test('a failed request shows the error and the line of code', async () => {
  expect((await callWhenReady(ELYSIA, '/orders/0')).status).toBe(500)
  await openLatestTrace(ELYSIA, 'error')
  await page.getByRole('heading', { name: 'TypeError' }).waitFor()
  expect(await page.getByRole('complementary').innerText()).toContain('src/index.ts')
})

test('a rule created on the page alerts a real destination on the same machine', async () => {
  const received: { test: boolean; errors: { title: string }[] }[] = []
  using receiver = Bun.serve({
    port: 4920,
    async fetch(request) {
      received.push((await request.json()) as (typeof received)[number])
      return new Response()
    },
  })
  await page.goto(`${WEB}/alerts`)
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'Create rule' }).click()
  const form = page.getByRole('dialog')
  await form.getByLabel('Rule name').fill('New errors in the shop')
  await form.getByRole('button', { name: 'New errors', exact: true }).click()
  await form.getByLabel('Webhook URL').fill(`http://host.docker.internal:${receiver.port}`)
  await form.getByRole('button', { name: 'Send a test' }).click()
  await form.getByText('Sent. Check that it arrived.').waitFor()
  expect(received).toMatchObject([{ test: true }])

  await form.getByRole('button', { name: 'Create rule' }).click()
  // The page updates on its own. Wait for the worker to evaluate once and the page to refresh once.
  await page
    .getByRole('article')
    .getByText(/^Last alert sent/)
    .waitFor({ timeout: 75_000 })
  expect(received).toHaveLength(2)
  expect(received[1]).toMatchObject({
    test: false,
    errors: [{ title: expect.stringContaining('TypeError') }],
  })
}, 90_000)

test.each(OTHERS)(
  'a %s app connects from the connect page and shows its own steps',
  async (_, app, steps) => {
    await page.goto(`${WEB}/connect`)
    await page.waitForLoadState('networkidle')
    await followGuide(app)
    expect((await callWhenReady(app, '/orders/1')).status).toBe(200)
    await openLatestTrace(app)
    const tree = page.getByRole('tree')
    await tree.waitFor()
    const seen = await tree.innerText()
    for (const step of steps) expect(seen).toContain(step)
  },
)

test('AI on the same machine explains an error, every claim opens its evidence, and a made-up claim is hidden', async () => {
  await page.goto(`${WEB}/settings/ai`)
  await page.waitForLoadState('networkidle')
  await page.getByLabel('Provider').click()
  await page.getByRole('option', { name: 'Self-hosted model' }).click()
  const address = page.getByLabel('Server address')
  // The page suggests the address of Ollama on the same machine, and the test only changes the port
  await address.fill((await address.inputValue()).replace('11434', new URL(ai.baseUrl).port))
  await page.getByLabel('Model').fill('demo')
  await page.getByRole('button', { name: 'Test and save' }).click()
  await page.getByText('Connected', { exact: true }).waitFor()

  await page.goto(`${WEB}/errors`)
  await page.waitForLoadState('networkidle')
  await page.getByRole('link', { name: 'TypeError' }).click()
  await page.getByRole('button', { name: 'Explain this issue' }).click()
  await page.getByText('while reading the order').waitFor()
  expect(await page.getByText('redis-cache').count()).toBe(0)

  await page.getByRole('button', { name: 'Evidence: TypeError' }).first().click()
  await page.getByRole('dialog').getByText('src/index.ts').waitFor()
  await page.keyboard.press('Escape')
})

test('a resolved error reopens on its own when it happens again', async () => {
  await page.goto(`${WEB}/errors`)
  await page.waitForLoadState('networkidle')
  await page.getByRole('link', { name: 'TypeError' }).click()
  await page.getByRole('button', { name: 'Mark as resolved' }).click()
  await page.getByText('TypeError: Resolved').waitFor()

  await callWhenReady(ELYSIA, '/orders/0')
  // Wait for the trace to complete and for one more worker run
  await Bun.sleep(25_000)
  await page.goto(`${WEB}/errors`)
  await page.getByText('Came back').waitFor()
  await page.getByText('2 times').waitFor()
})

test('adding an email gives a link, and a friend opens it, creates an account and sees the projects', async () => {
  await page.goto(`${WEB}/settings/members`)
  await page.waitForLoadState('networkidle')
  const copy = page.getByRole('button', { name: `Copy invite link for ${FRIEND.email}` })
  expect(await copy.count()).toBe(0)
  await page.getByLabel('Email of the person to invite').fill(FRIEND.email)
  await page.getByRole('button', { name: 'Add email' }).click()
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await copy.click()
  const link = await page.evaluate(() => navigator.clipboard.readText())

  await friend.goto(link)
  await friend.waitForLoadState('networkidle')
  await friend.getByRole('heading', { name: `${OWNER.name} invited you to ${ORGANIZATION}` }).waitFor()
  await friend.getByLabel('Name', { exact: true }).fill(FRIEND.name)
  await friend.getByLabel('Password').fill(FRIEND.password)
  await friend.getByRole('button', { name: 'Create account and join' }).click()
  await friend.getByRole('button', { name: `Shop ${ORGANIZATION}` }).waitFor()
})

test('a new organization can try the sample data, outsiders cannot see it, and it can be deleted', async () => {
  await friend.goto(`${WEB}/organizations/new`)
  await friend.waitForLoadState('networkidle')
  await friend.getByLabel('Organization name').fill('Mali Studio')
  await friend.getByRole('button', { name: 'Create organization' }).click()
  await friend.getByRole('button', { name: 'Try the sample data' }).click()
  const banner = friend.getByRole('complementary', { name: 'Sample data' })
  await banner.waitFor({ timeout: 60_000 })
  await friend.getByRole('link', { name: 'Open an example trace' }).first().waitFor()

  const sample = new URL(friend.url()).searchParams.get('project')
  expect((await page.request.get(`${WEB}/api/projects/${sample}/overview?range=6h`)).status()).toBe(404)

  await banner.getByRole('button', { name: 'Delete' }).click()
  await friend.getByRole('button', { name: 'Delete sample data' }).click()
  await friend.getByRole('heading', { name: 'Mali Studio has no projects yet' }).waitFor()
}, 90_000)

test('a forgotten password can be reset with a command on the server', async () => {
  const output = await compose('exec', '-T', 'web', 'bun', 'apps/web/dist/reset-password.js', FRIEND.email)
  const link = /http\S+/.exec(output)![0]
  expect(new URL(link).origin).toBe(WEB)
  await friend.goto(link)
  await friend.waitForLoadState('networkidle')
  await friend.getByLabel('New password').fill('brand-new-password')
  await friend.getByRole('button', { name: 'Save and sign in' }).click()
  await friend.getByRole('button', { name: `Shop ${ORGANIZATION}` }).waitFor()
})

test('after stopping and starting everything, the data is still there and nobody has to sign in again', async () => {
  await compose('down')
  await start()
  await page.goto(`${WEB}/requests`)
  await page.getByText('5 requests').waitFor()
})
