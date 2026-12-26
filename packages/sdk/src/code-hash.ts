import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'

/** What the app runs, and the files that say which version of each library it gets */
const CODE =
  /\.[cm]?[jt]sx?$|^(package|package-lock|npm-shrinkwrap)\.json$|^(bun\.lockb?|yarn\.lock|pnpm-lock\.yaml)$/

/** Hidden folders hold caches and tools, except the ones that frameworks build into */
const BUILT = new Set(['.next', '.output'])

/** Far more than an app has. The app waits while we read, so give up on a folder that holds other things too. */
const MAX_ITEMS = 20_000
const MAX_BYTES = 100 * 1024 * 1024

export const ancestors = (folder: string): string[] =>
  folder === dirname(folder) ? [folder] : [folder, ...ancestors(dirname(folder))]

const isWorkspace = (folder: string) =>
  existsSync(join(folder, 'pnpm-workspace.yaml')) ||
  Boolean(JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')).workspaces)

/** Everything the app may be made of. In a monorepo that is all of it, because an app can use any package in there. */
function appFolder(start: string): string | undefined {
  // The top of the disk holds the whole system, not only the app
  const folders = ancestors(start).slice(0, -1)
  const packages = folders.filter((folder) => existsSync(join(folder, 'package.json')))
  return packages.find(isWorkspace) ?? packages[0] ?? folders[0]
}

function itemsIn(folder: string) {
  try {
    return readdirSync(folder, { withFileTypes: true })
  } catch {
    // Such as the data of a database next to the app, which only the database may read
    return []
  }
}

function codeIn(root: string): string[] {
  let seen = 0
  const search = (folder: string): string[] =>
    itemsIn(folder).flatMap((item) => {
      if (++seen > MAX_ITEMS) throw new Error('Too many files')
      const path = join(folder, item.name)
      if (item.isFile()) return CODE.test(item.name) ? [path] : []
      const hidden = item.name.startsWith('.') && !BUILT.has(item.name)
      return item.isDirectory() && !hidden && item.name !== 'node_modules' ? search(path) : []
    })
  return search(root).toSorted()
}

/**
 * Stands for the code of the app that `entry` starts. It is the same on every machine and after every restart,
 * and changes with the code or the libraries. Files that an app writes while it runs, such as uploads, don't count.
 */
export function codeHash(entry: string): string {
  const start = dirname(entry)
  const root = appFolder(start)
  const found = root ? codeIn(root) : []
  // An app compiled into one executable has no folder, only an entry
  const files = found.length > 0 ? found : [entry]
  if (files.reduce((bytes, file) => bytes + statSync(file).size, 0) > MAX_BYTES)
    throw new Error('Too much code')
  const hash = createHash('sha256')
  for (const file of files) {
    const content = readFileSync(file)
    // Code has no zero bytes. Video does, and `.ts` is a format of video too.
    if (!content.includes(0))
      hash.update(`${relative(root ?? start, file)}\0${content.length}\0`).update(content)
  }
  return hash.digest('hex')
}
