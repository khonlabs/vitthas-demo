import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { $ } from 'bun'
import { deployedVersion } from '../src/version'

const production = { NODE_ENV: 'production' }

let root: string
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'vitthas-version-'))
})
afterAll(() => rm(root, { recursive: true }))

const write = (folder: string, files: Record<string, string | Uint8Array>) =>
  Promise.all(Object.entries(files).map(([name, content]) => Bun.write(join(folder, name), content)))

describe('an app with a commit', () => {
  const git = (folder: string) =>
    $.cwd(folder).env({
      ...process.env,
      GIT_AUTHOR_NAME: 'a',
      GIT_AUTHOR_EMAIL: 'a@b.c',
      GIT_COMMITTER_NAME: 'a',
      GIT_COMMITTER_EMAIL: 'a@b.c',
    })

  let folder: string
  let commit: string
  beforeAll(async () => {
    folder = join(root, 'repository/apps/api')
    await mkdir(folder, { recursive: true })
    await $`git init -q ${join(root, 'repository')}`
    await git(folder)`git commit -q --allow-empty -m first`
    commit = (await git(folder)`git rev-parse --short=7 HEAD`.text()).trim()
  })

  test('the commit that the host says it deployed is the version', () => {
    const told = 'd0beb8f5c55b36df7d674d55965a23b8d54ad69b'
    expect(deployedVersion({ env: { RAILWAY_GIT_COMMIT_SHA: told } })).toBe('d0beb8f')
    expect(deployedVersion({ env: { SOURCE_COMMIT: 'HEAD', RENDER_GIT_COMMIT: told } })).toBe('d0beb8f')
  })

  test('the commit that is checked out is the version', async () => {
    expect(deployedVersion({ env: production, folder })).toBe(commit)
    await git(folder)`git pack-refs --all`
    expect(deployedVersion({ env: production, folder })).toBe(commit)
    await git(folder)`git checkout -q --detach`
    expect(deployedVersion({ env: production, folder })).toBe(commit)
  })

  test('changes on a developer machine are not deploys, and an image that never sets NODE_ENV is one', () => {
    expect(deployedVersion({ env: {}, folder, inContainer: false })).toBeUndefined()
    expect(deployedVersion({ env: { NODE_ENV: 'development' }, folder, inContainer: true })).toBeUndefined()
    expect(deployedVersion({ env: {}, folder, inContainer: true })).toBe(commit)
  })
})

describe('an app without a commit', () => {
  let app: string
  let copies = 0
  beforeEach(async () => {
    app = join(root, `app-${copies++}`)
    await write(app, {
      'package.json': '{ "name": "api" }',
      'bun.lock': 'elysia 1.4.33',
      'src/index.ts': "import './orders'",
      'src/orders.ts': 'export const find = () => 1',
    })
  })

  const versionOf = (folder: string, entry = 'src/index.ts') =>
    deployedVersion({ env: production, folder, entry: join(folder, entry) })

  /** The version before and after writing these files */
  async function change(files: Record<string, string | Uint8Array>, folder = app, entry?: string) {
    const before = versionOf(folder, entry)
    await write(folder, files)
    return { before, after: versionOf(folder, entry) }
  }

  test('the version is an ID that is the same for the same code in another folder', async () => {
    const copy = `${app}-on-another-server`
    await cp(app, copy, { recursive: true })
    expect(versionOf(app)).toMatch(/^build [\da-f]{7}$/)
    expect(versionOf(copy)).toBe(versionOf(app))
  })

  test.each([
    ['the code changes', { 'src/orders.ts': 'export const find = () => 2' }],
    ['a file is added', { 'src/users.ts': '' }],
    ['a library is updated', { 'bun.lock': 'elysia 1.4.34' }],
    ['a build into a hidden folder changes', { '.output/server/index.mjs': 'export {}' }],
  ])('the version changes when %s', async (_, files) => {
    const { before, after } = await change(files)
    expect(after).toMatch(/^build /)
    expect(after).not.toBe(before)
  })

  test('the version changes when a file gets another name', async () => {
    const before = versionOf(app)
    await $`mv ${app}/src/orders.ts ${app}/src/order.ts`
    expect(versionOf(app)).not.toBe(before)
  })

  test('what an app writes while it runs does not change the version', async () => {
    const { before, after } = await change({
      '.env': 'PORT=3000',
      'data/orders.json': '[]',
      'logs/today.log': 'started',
      'uploads/movie.ts': new Uint8Array([0x47, 0x40, 0, 0x10]),
      'node_modules/.cache/compiled.js': '1',
    })
    expect(after).toBe(before)
  })

  test('a change in another package of the monorepo changes the version', async () => {
    await write(app, {
      'package.json': '{ "workspaces": ["apps/*", "packages/*"] }',
      'apps/api/package.json': '{ "name": "api" }',
      'apps/api/src/index.ts': "import '@shop/orders'",
      'packages/orders/index.ts': '1',
    })
    const { before, after } = await change({ 'packages/orders/index.ts': '2' }, app, 'apps/api/src/index.ts')
    expect(after).not.toBe(before)
  })

  test('an app that only has its built files gets a version', async () => {
    const image = `${app}-image`
    await write(image, { 'dist/main.js': '1', 'dist/orders.js': '1' })
    // `node dist/main` starts main.js too
    const { before, after } = await change({ 'dist/orders.js': '2' }, image, 'dist/main')
    expect(before).toMatch(/^build /)
    expect(after).not.toBe(before)
  })

  test('an app started by the command of a library gets the version of its own code', async () => {
    const before = versionOf(app)
    expect(versionOf(app, 'node_modules/next/dist/bin/next')).toBe(before)
  })

  test('an app next to more files than any app has starts without a version', async () => {
    await $`mkdir ${app}/uploads && cd ${app}/uploads && seq 20001 | xargs touch`.quiet()
    expect(versionOf(app)).toBeUndefined()
  })

  test('a broken checkout does not stop the app from getting a version', async () => {
    const before = versionOf(app)
    await write(app, { '.git/HEAD': 'ref: refs/heads/gone' })
    expect(versionOf(app)).toBe(before)
  })
})
