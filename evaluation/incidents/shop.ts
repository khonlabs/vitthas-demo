import { cp, mkdir, open } from 'node:fs/promises'
import { join } from 'node:path'
import { ADAPTERS, sdkFile } from '@vitthas/semantics'
import { $ } from 'bun'
import type { startShopDatabase } from './database'
import type { Change, Service } from './incidents'
import { startProviders } from './providers'
import { createRepository, SERVICES } from './repository'

const ROOT = join(import.meta.dir, '../..')

/** Installs once in the parent folder, so every shop inside shares the same libraries. The SDK comes from the files users get. */
export async function installShop(work: string) {
  await $`bun run --filter @vitthas/ingest sdk`.cwd(ROOT).quiet()
  await mkdir(join(work, 'sdk'), { recursive: true })
  for (const file of ['package.json', 'bun.lock'])
    await cp(join(ROOT, 'evaluation/shop', file), join(work, file))
  for (const adapter of ADAPTERS)
    await cp(join(ROOT, 'apps/ingest/dist/sdk', sdkFile(adapter)), join(work, 'sdk', sdkFile(adapter)))
  await $`bun install --frozen-lockfile`.cwd(work).quiet()
  await $`bun add --no-save ${ADAPTERS.map((adapter) => `./sdk/${sdkFile(adapter)}`)}`.cwd(work).quiet()
}

async function freePort() {
  const server = Bun.serve({ port: 0, fetch: () => new Response() })
  const port = String(server.port)
  await server.stop(true)
  return port
}

type Options = {
  work: string
  name: string
  database: Awaited<ReturnType<typeof startShopDatabase>>
  /** The OpenTelemetry variables that say where traces go. */
  telemetry: Record<string, string>
}

export type Deployed = Change & { version: string; at: number }

/** One shop with its own database, providers, logs and git history. Deploys work like they do in production. */
export async function openShop({ work, name, database, telemetry }: Options) {
  const directory = join(work, name)
  const logs = join(directory, 'logs')
  await mkdir(logs, { recursive: true })
  const repository = await createRepository(join(directory, 'repository'), Date.now())

  const providers = startProviders()
  const ports: Record<Service, string> = { catalog: await freePort(), orders: await freePort() }
  const urls = { catalog: `http://localhost:${ports.catalog}`, orders: `http://localhost:${ports.orders}` }
  const env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    NODE_ENV: 'production',
    DATABASE_URL: await database.create(name),
    CATALOG_URL: urls.catalog,
    ...providers.env,
    ...telemetry,
  }
  const running = new Map<Service, Bun.Subprocess>()

  /** The running version must not change with the repository, so each release gets its own folder. */
  async function release(service: Service) {
    const version = await repository.versionOf(service)
    const target = join(directory, 'releases', `${service}-${version}`)
    for (const entry of ['shared', service, 'tsconfig.json'])
      await cp(join(repository.directory, entry), join(target, entry), { recursive: true })
    const previous = running.get(service)
    previous?.kill()
    await previous?.exited
    const log = await open(join(logs, `${service}.log`), 'a')
    const app = Bun.spawn(['bun', 'src/main.ts'], {
      cwd: join(target, service),
      env: { ...env, PORT: ports[service], OTEL_RESOURCE_ATTRIBUTES: `service.version=${version}` },
      stdout: log.fd,
      stderr: log.fd,
    })
    await log.close()
    running.set(service, app)
    for (const deadline = Date.now() + 20_000; Date.now() < deadline; await Bun.sleep(50))
      if (await fetch(urls[service]).catch(() => null)) return
    throw new Error(`${name} could not start ${service} ${version}, see ${logs}`)
  }

  for (const service of SERVICES) await release(service)

  return {
    ...urls,
    logs,
    setProviderFault: providers.setFault,
    async deploy(change: Change): Promise<Deployed> {
      const at = Date.now()
      const version = await repository.apply(change, at)
      await release(change.service)
      return { ...change, version, at }
    },
    async close() {
      for (const app of running.values()) app.kill()
      await Promise.all([...running.values()].map((app) => app.exited))
      await providers.stop()
    },
  }
}
export type OpenShop = Awaited<ReturnType<typeof openShop>>
