import { cp } from 'node:fs/promises'
import { join } from 'node:path'
import { $ } from 'bun'
import type { Change, Service } from './incidents'

const SOURCE = join(import.meta.dir, '../shop')
const CHANGES = join(import.meta.dir, 'changes')

export const SERVICES: Service[] = ['catalog', 'orders']

/** Every deploy raises the minor version in `package.json`, and the shop runs with it as `service.version`. */
const nextVersion = (version: string) =>
  version.replace(/\d+(?=\.\d+$)/, (minor) => String(Number(minor) + 1))

/** The shop's code with a git history, as if a team had worked on it. `at` is the time of the commit. */
export async function createRepository(directory: string, at: number) {
  for (const entry of ['shared', ...SERVICES, 'database.sql', 'tsconfig.json'])
    await cp(join(SOURCE, entry), join(directory, entry), { recursive: true })

  const git = (time: number, ...args: string[]) => {
    const date = new Date(time).toISOString()
    return $`git -c user.name=Dev -c user.email=dev@example.com ${args}`
      .cwd(directory)
      .env({ ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date })
      .quiet()
  }
  const commit = async (time: number, message: string) => {
    await git(time, 'add', '.')
    await git(time, 'commit', '--message', message)
  }
  const manifestOf = (service: Service) => Bun.file(join(directory, service, 'package.json'))
  const versionOf = async (service: Service): Promise<string> => (await manifestOf(service).json()).version

  await git(at, 'init', '--initial-branch=main')
  await commit(at, 'Online shop')

  return {
    directory,
    versionOf,
    /** Changes the code, raises the version and commits. Returns the new version. */
    async apply({ service, patch, message }: Change, time: number) {
      await $`patch --quiet --strip=1 --input=${join(CHANGES, `${patch}.patch`)}`.cwd(directory).quiet()
      const version = nextVersion(await versionOf(service))
      const manifest = await manifestOf(service).json()
      await manifestOf(service).write(`${JSON.stringify({ ...manifest, version }, null, 2)}\n`)
      await commit(time, `${service} ${version}: ${message}`)
      return version
    },
  }
}
