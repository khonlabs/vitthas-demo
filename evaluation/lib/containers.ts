import { $ } from 'bun'

type Stats = {
  cpu_stats: { cpu_usage: { total_usage: number } }
  memory_stats: { usage: number; stats: { inactive_file?: number; total_inactive_file?: number } }
}

/** All CPU time the container has used and its memory now, without the file cache. */
export async function containerUsage(container: string) {
  const response = await fetch(`http://docker/containers/${container}/stats?stream=false&one-shot=true`, {
    unix: '/var/run/docker.sock',
  })
  const { cpu_stats, memory_stats } = (await response.json()) as Stats
  const { inactive_file, total_inactive_file } = memory_stats.stats
  return {
    cpuMs: cpu_stats.cpu_usage.total_usage / 1e6,
    memoryMb: (memory_stats.usage - (inactive_file ?? total_inactive_file ?? 0)) / 1024 ** 2,
  }
}

/** Keeps this process and its threads off the CPUs being measured. On macOS containers already run in a separate VM. */
export const keepOnCpus = async (cpus: string) => {
  if (process.platform === 'linux')
    await $`taskset --all-tasks --cpu-list --pid ${cpus} ${process.pid}`.quiet()
}
