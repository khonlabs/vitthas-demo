/**
 * เปิดแอปจริงสามตัวใน Node.js และ Bun ทำให้เกิดข้อผิดพลาดที่รู้สาเหตุ แล้วเก็บสิ่งที่ OpenTelemetry บันทึกไว้เป็นชุดตัวอย่าง
 * แต่ละแอปรันสองเวอร์ชันและติดตั้งคนละที่ เพราะการแก้โค้ดส่วนอื่นหรือย้ายเครื่องต้องไม่ทำให้กลุ่มเดิมแตก
 *
 *   bun run capture     ต้องเปิด `bun run infra` ไว้ก่อน
 */
import { cp, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { $ } from 'bun'
import { build } from 'esbuild'
import { APPS, createRandom } from './samples'

const HERE = import.meta.dir
const WORK = join(HERE, '.work')
const OUTPUT = join(HERE, '../../packages/core/evaluation')
const DATABASE_URL = 'postgres://vitthas:vitthas@localhost:5432/vitthas'
const ROUNDS = 3

type Event = { port?: number; defect?: string; route?: string } & Record<string, string>
type App = keyof typeof APPS

/** ข้อความและ stack ของสอง runtime ต่างกันแม้เป็นโค้ดเดียวกัน จึงแยกชุดตัวอย่าง */
const PRELOAD = { node: '--import', bun: '--preload' }
type Runtime = keyof typeof PRELOAD

/** booking รวมเป็นไฟล์เดียวเหมือนแอปที่ใช้ bundler ส่วนอีกสองแอปแปลงทีละไฟล์เหมือน tsc */
async function compile(app: App, version: string, root: string) {
  const source = join(WORK, 'src', app, version)
  await rm(source, { recursive: true, force: true })
  await cp(join(HERE, app), source, { recursive: true })
  if (version === 'v2') await $`patch --quiet --strip=0 --input=v2.patch`.cwd(source)
  const files = [...new Bun.Glob('src/**/*.ts').scanSync({ cwd: source, absolute: true })]
  const bundled = app === 'booking'
  await build({
    entryPoints: bundled ? [join(source, 'src/main.ts')] : files,
    outbase: join(source, 'src'),
    outdir: join(root, 'dist'),
    bundle: bundled,
    packages: bundled ? 'external' : undefined,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
  })
  await Bun.write(join(root, 'package.json'), '{ "type": "module" }')
}

async function capture(
  runtime: Runtime,
  app: App,
  version: string,
  install: string,
  urls: Record<string, string>,
) {
  const root = join(WORK, 'run', runtime, app, version, install)
  await compile(app, version, root)
  const child = Bun.spawn([runtime, PRELOAD[runtime], join(HERE, 'telemetry.mjs'), 'dist/main.js'], {
    cwd: root,
    env: { PATH: process.env.PATH, DATABASE_URL, ...urls },
    stdout: 'pipe',
    stderr: 'inherit',
  })
  const events: Event[] = []
  const listening = Promise.withResolvers<number>()
  const reading = (async () => {
    let pending = ''
    for await (const chunk of child.stdout.pipeThrough(new TextDecoderStream())) {
      const lines = (pending + chunk).split('\n')
      pending = lines.pop() ?? ''
      for (const line of lines) {
        const event = JSON.parse(line) as Event
        if (event.port) listening.resolve(event.port)
        else events.push(event)
      }
    }
  })()

  const port = await listening.promise
  const random = createRandom(app.length * 1000 + version.length + install.length)
  if (app === 'shop')
    await send(port, 'setup', { method: 'POST', path: '/users', body: { email: 'taken@example.com' } })
  for (const [defect, calls] of Object.entries(APPS[app]))
    for (const call of calls)
      for (let round = 0; round < ROUNDS; round++) {
        const before = events.length
        const request = call(random)
        await send(port, defect, request)
        // stdout มาถึงช้ากว่าคำตอบของ HTTP เล็กน้อย
        for (let wait = 0; events.length === before && wait < 100; wait++) await Bun.sleep(5)
        if (events.length !== before + 1)
          throw new Error(`${app} ${version} ${defect} ${request.path} ได้ ${events.length - before} ข้อผิดพลาด`)
      }
  child.kill()
  await reading

  const clean = (stack: string) => stack.replaceAll(root, install).replaceAll(HERE, install)
  return events.map((event) => ({
    app,
    version,
    defect: event.defect!,
    route: event.route!,
    type: event['exception.type']!,
    message: clean(event['exception.message'] ?? ''),
    stacktrace: clean(event['exception.stacktrace'] ?? ''),
  }))
}

type Call = { method: string; path: string; body?: unknown; headers?: Record<string, string> }

const send = (port: number, defect: string, { method, path, body, headers }: Call) =>
  fetch(`http://localhost:${port}${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-defect': defect, ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

await rm(WORK, { recursive: true, force: true })
await mkdir(WORK, { recursive: true })
const upstream = Bun.serve({
  port: 0,
  async fetch(request) {
    const { pathname } = new URL(request.url)
    if (pathname === '/slow') await Bun.sleep(1000)
    return new Response(null, { status: Number(pathname.slice(1)) || 200 })
  },
})
const urls = {
  UPSTREAM_URL: `http://localhost:${upstream.port}`,
  SLOW_URL: `http://localhost:${upstream.port}/slow`,
  // port 9 ไม่มีใครฟัง จึงต่อไม่ได้เสมอ
  CLOSED_URL: 'http://127.0.0.1:9',
}

for (const runtime of Object.keys(PRELOAD) as Runtime[]) {
  const occurrences = []
  for (const app of Object.keys(APPS) as App[])
    for (const [version, install] of [
      ['v1', '/srv/app'],
      ['v2', '/home/deploy/releases/current'],
    ] as const)
      occurrences.push(...(await capture(runtime, app, version, install, urls)))
  // หนึ่งบรรทัดต่อหนึ่งครั้ง เก็บใหม่แล้วเห็นใน git ว่าตัวไหนเปลี่ยน
  const lines = occurrences.map((occurrence) => JSON.stringify(occurrence)).join(',\n')
  await Bun.write(join(OUTPUT, `corpus.${runtime}.json`), `[\n${lines}\n]\n`)
  const defects = new Set(occurrences.map(({ app, defect }) => `${app} ${defect}`))
  console.log(`${runtime}: ${occurrences.length} ครั้งจาก ${defects.size} สาเหตุ`)
}
await upstream.stop(true)
await rm(WORK, { recursive: true, force: true })
