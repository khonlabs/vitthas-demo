import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BUILD_PREFIX } from '@vitthas/semantics'
import { ancestors, codeHash } from './code-hash'

type App = {
  env: Record<string, string | undefined>
  folder: string
  /** The file that the process was started with */
  entry: string | undefined
  inContainer: boolean
}

/** Where a host tells the app which commit it runs */
const COMMIT_VARIABLES = [
  'SOURCE_COMMIT', // Coolify
  'RAILWAY_GIT_COMMIT_SHA',
  'RENDER_GIT_COMMIT',
  'HEROKU_BUILD_COMMIT',
  'HEROKU_SLUG_COMMIT',
]

/** A host may also say something like `HEAD`, which is the same after every deploy */
const COMMIT = /^[\da-f]{7,64}$/i

/** As long as GitHub and `git log --oneline` show it */
const SHORT = 7

const read = (path: string) => readFileSync(path, 'utf8').trim()

/** What is checked out, for an app that is updated with `git pull` */
function readCheckout(git: string) {
  const head = read(join(git, 'HEAD'))
  const branch = /^ref: (.+)$/.exec(head)?.[1]
  if (!branch) return head
  const file = join(git, branch)
  if (existsSync(file)) return read(file)
  // Git moves branches that have not changed for a while into one file
  return read(join(git, 'packed-refs'))
    .split('\n')
    .find((line) => line.endsWith(` ${branch}`))
    ?.split(' ')[0]
}

function checkedOutCommit(folder: string) {
  const git = ancestors(folder)
    .map((parent) => join(parent, '.git'))
    .find(existsSync)
  try {
    const commit = git && readCheckout(git)
    return commit && COMMIT.test(commit) ? commit : undefined
  } catch {
    return undefined
  }
}

/** Every change on a developer's machine would look like a deploy. Many images never set `NODE_ENV`, but code is rarely written in a container. */
const isDeployed = ({ env, inContainer }: App) =>
  env.NODE_ENV === 'production' || (inContainer && !['development', 'test'].includes(env.NODE_ENV ?? ''))

/** A command of a library, such as `next start`, is not where the code of the app is */
const entryOf = ({ entry, folder }: App) =>
  entry && !entry.includes('/node_modules/') ? entry : join(folder, 'index.js')

function hashOf(app: App) {
  try {
    return codeHash(entryOf(app))
  } catch {
    return undefined
  }
}

const thisApp = (): App => ({
  env: process.env,
  folder: process.cwd(),
  entry: process.argv[1],
  // Docker and Podman
  inContainer: existsSync('/.dockerenv') || existsSync('/run/.containerenv'),
})

/**
 * What this deploy runs: the commit, or an ID made from the files of the app when there is no commit to find.
 * Few apps raise the version in `package.json` every time, so either says more about what changed.
 */
export function deployedVersion(given: Partial<App> = {}): string | undefined {
  const app = { ...thisApp(), ...given }
  const told = COMMIT_VARIABLES.map((name) => app.env[name]).find((value) => value && COMMIT.test(value))
  if (told) return told.slice(0, SHORT)
  if (!isDeployed(app)) return undefined
  const commit = checkedOutCommit(app.folder)
  if (commit) return commit.slice(0, SHORT)
  const hash = hashOf(app)
  return hash && BUILD_PREFIX + hash.slice(0, SHORT)
}
