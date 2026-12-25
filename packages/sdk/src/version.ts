import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

type Environment = Record<string, string | undefined>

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

/** The commit that is checked out, for an app that is updated with `git pull` */
function checkedOutCommit(folder = process.cwd()): string | undefined {
  const git = join(folder, '.git')
  if (!existsSync(git)) return folder === dirname(folder) ? undefined : checkedOutCommit(dirname(folder))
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

/**
 * The commit that this deploy runs. Few apps raise the version in `package.json` every time, so it says more about what changed.
 * On a developer's machine every commit would look like a deploy, so the folder is only read in production.
 */
export function deployedCommit(env: Environment = process.env, folder?: string) {
  const told = COMMIT_VARIABLES.map((name) => env[name]).find((value) => value && COMMIT.test(value))
  if (told) return told.slice(0, SHORT)
  if (env.NODE_ENV !== 'production') return undefined
  try {
    const commit = checkedOutCommit(folder)
    return commit && COMMIT.test(commit) ? commit.slice(0, SHORT) : undefined
  } catch {
    return undefined
  }
}
