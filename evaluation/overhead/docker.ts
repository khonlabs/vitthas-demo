import { cpus } from 'node:os'
import { $ } from 'bun'
import { containerUsage, keepOnCpus } from '../lib/containers'

/** The app gets one CPU to itself. The database, the load generator and the collector share the rest. */
const APP_CPU = '0'
const OTHER_CPUS = `1-${cpus().length - 1}`

export const NETWORK = 'vitthas-overhead'
const DATABASE = 'vitthas-overhead-postgres'
const APP = 'vitthas-overhead-app'
const DATABASE_URL = `postgres://postgres:postgres@${DATABASE}:5432/postgres`

const environment = (values: Record<string, string | number>) =>
  Object.entries(values).flatMap(([name, value]) => ['--env', `${name}=${value}`])

const docker = (...args: string[]) => $`docker ${args}`.quiet()
const remove = (container: string) => docker('rm', '--force', '--volumes', container).nothrow()

/** This process is also the collector, so it must not take the app's CPU. */
export const stayOffAppCpu = () => keepOnCpus(OTHER_CPUS)

export async function startDatabase(directory: string) {
  await docker('network', 'create', NETWORK).nothrow()
  await remove(DATABASE)
  await docker(
    'run',
    '--detach',
    '--name',
    DATABASE,
    '--network',
    NETWORK,
    '--cpuset-cpus',
    OTHER_CPUS,
    '--tmpfs',
    '/var/lib/postgresql',
    ...environment({ POSTGRES_PASSWORD: 'postgres' }),
    '--volume',
    `${directory}/database.sql:/docker-entrypoint-initdb.d/database.sql:ro`,
    'postgres:18-alpine',
  )
  // The temporary server used during setup does not accept TCP, so a TCP connection means the data is loaded.
  while ((await docker('exec', DATABASE, 'pg_isready', '--host', '127.0.0.1').nothrow()).exitCode !== 0)
    await Bun.sleep(200)
}

export async function startApp(image: string, command: string[], env: Record<string, string>) {
  await remove(APP)
  await docker(
    'run',
    '--detach',
    '--name',
    APP,
    '--network',
    NETWORK,
    '--cpuset-cpus',
    APP_CPU,
    '--add-host',
    'host.docker.internal:host-gateway',
    ...environment({ NODE_ENV: 'production', DATABASE_URL, ...env }),
    image,
    ...command,
  )

  return {
    url: `http://${APP}:3000`,
    usage: () => containerUsage(APP),
    logs: async () => (await docker('logs', APP)).stderr.toString(),
    stop: () => remove(APP),
  }
}

export const runK6 = (script: string, env: Record<string, string | number>) =>
  docker(
    'run',
    '--rm',
    '--network',
    NETWORK,
    '--cpuset-cpus',
    OTHER_CPUS,
    '--volume',
    `${script}:/load.js:ro`,
    ...environment(env),
    'grafana/k6',
    'run',
    '--quiet',
    '/load.js',
  ).json()

export async function cleanUp() {
  await Promise.all([remove(APP), remove(DATABASE)])
  await docker('network', 'rm', NETWORK).nothrow()
}
