import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ADAPTERS, type Adapter, SDK_VERSION, sdkFile } from '@vitthas/semantics'
import { $ } from 'bun'
import { build } from 'tsdown'
import workspace from '../package.json'

/**
 * รวม adapter แต่ละตัวเป็นไฟล์ `.tgz` ที่ติดตั้งได้ทันที ตัวรับ trace แจกไฟล์นี้ที่ `/sdk`
 * ข้างในเหมือนกับที่จะขึ้น npm ทุกอย่าง
 */
const root = join(import.meta.dir, '..')
const output = join(root, 'apps/ingest/dist/sdk')

type Dependencies = Record<string, string>

/** `catalog:` ใช้ได้เฉพาะใน repository นี้ */
const resolveCatalog = (dependencies: Dependencies) =>
  Object.fromEntries(
    Object.entries(dependencies).map(([name, version]) => {
      if (version !== 'catalog:opentelemetry') return [name, version]
      return [name, (workspace.workspaces.catalogs.opentelemetry as Dependencies)[name]]
    }),
  )

const exportsOf = (extension: 'mjs' | 'cjs', types: 'd.mts' | 'd.cts') => ({
  types: `./dist/index.${types}`,
  default: `./dist/index.${extension}`,
})

async function pack(framework: Adapter) {
  const source = join(root, 'packages', `sdk-${framework}`)
  const { name, dependencies, peerDependencies } = await Bun.file(join(source, 'package.json')).json()
  const staging = await mkdtemp(join(tmpdir(), 'vitthas-sdk-'))
  try {
    await build({
      cwd: source,
      config: false,
      entry: 'src/index.ts',
      outDir: join(staging, 'dist'),
      format: ['esm', 'cjs'],
      platform: 'node',
      target: 'node22',
      dts: true,
      logLevel: 'warn',
      deps: {
        alwaysBundle: /^@vitthas\//,
        // library ที่ลืมประกาศทำให้ build ไม่ผ่าน แทนที่จะพังในเครื่องของผู้ใช้
        onlyBundle: [],
        onlyImport: Object.keys({ ...dependencies, ...peerDependencies }),
      },
    })
    await Bun.write(
      join(staging, 'package.json'),
      JSON.stringify(
        {
          name,
          version: SDK_VERSION,
          type: 'module',
          exports: { '.': { import: exportsOf('mjs', 'd.mts'), require: exportsOf('cjs', 'd.cts') } },
          files: ['dist'],
          // OpenTelemetry ไม่รองรับรุ่นที่เก่ากว่านี้
          engines: { node: '>=22.15.0' },
          dependencies: resolveCatalog(dependencies),
          peerDependencies,
        },
        null,
        2,
      ),
    )
    await Bun.write(join(staging, 'README.md'), Bun.file(join(source, 'README.md')))
    await $`bun pm pack --filename ${join(output, sdkFile(framework))} --quiet`.cwd(staging).quiet()
  } finally {
    await rm(staging, { recursive: true })
  }
}

await rm(output, { recursive: true, force: true })
await mkdir(output, { recursive: true })
await Promise.all(ADAPTERS.map(pack))
console.log(`SDK ${SDK_VERSION} พร้อมแจกจาก ${output}`)
