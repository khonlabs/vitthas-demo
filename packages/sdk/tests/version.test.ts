import { afterAll, beforeAll, expect, test } from 'bun:test'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { $ } from 'bun'
import { deployedCommit } from '../src/version'

const production = { NODE_ENV: 'production' }
const git = (folder: string) =>
  $.cwd(folder).env({
    ...process.env,
    GIT_AUTHOR_NAME: 'a',
    GIT_AUTHOR_EMAIL: 'a@b.c',
    GIT_COMMITTER_NAME: 'a',
    GIT_COMMITTER_EMAIL: 'a@b.c',
  })

let root: string
let app: string
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'vitthas-version-'))
  app = join(root, 'repository/apps/api')
  await mkdir(app, { recursive: true })
  await $`git init -q ${join(root, 'repository')}`
  await git(app)`git commit -q --allow-empty -m first`
})
afterAll(() => rm(root, { recursive: true }))

test('the commit that the host says it deployed is the version', () => {
  const commit = 'd0beb8f5c55b36df7d674d55965a23b8d54ad69b'
  expect(deployedCommit({ RAILWAY_GIT_COMMIT_SHA: commit })).toBe('d0beb8f')
  expect(deployedCommit({ SOURCE_COMMIT: 'HEAD', RENDER_GIT_COMMIT: commit })).toBe('d0beb8f')
})

test('an app that runs from a git checkout has the commit that is checked out, in production only', async () => {
  const commit = (await git(app)`git rev-parse --short=7 HEAD`.text()).trim()
  expect(deployedCommit(production, app)).toBe(commit)
  await git(app)`git pack-refs --all`
  expect(deployedCommit(production, app)).toBe(commit)
  await git(app)`git checkout -q --detach`
  expect(deployedCommit(production, app)).toBe(commit)
  expect(deployedCommit({ NODE_ENV: 'development' }, app)).toBeUndefined()
})

test('an app without a commit or with a broken checkout starts without one', async () => {
  expect(deployedCommit(production, root)).toBeUndefined()
  await Bun.write(join(root, 'broken/.git/HEAD'), 'ref: refs/heads/gone')
  expect(deployedCommit(production, join(root, 'broken'))).toBeUndefined()
})
