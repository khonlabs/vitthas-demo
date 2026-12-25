import { cp, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type Adapter, ADAPTERS, SDK_VERSION, sdkFile } from '@vitthas/semantics'
import { $ } from 'bun'
import { build } from 'tsdown'
import workspace from '../package.json'

/**
 * Bundles each adapter into a `.tgz` that can be installed right away. The trace receiver serves the files at `/sdk`.
 * The content is the same as what would go to npm.
 *
 * Apps lock the file they installed by its checksum, so a published file must stay available and never change.
 * `packages/sdk/published` keeps them all, and every build serves them next to the current version.
 *
 *   bun scripts/pack-sdk.ts          runs with every build of `ingest`
 *   bun scripts/pack-sdk.ts --keep   adds the current version to the published files, before a release
 */
const root = join(import.meta.dir, '..')
const output = join(root, 'apps/ingest/dist/sdk')
const published = join(root, 'packages/sdk/published')

type Dependencies = Record<string, string>

/** `catalog:` works only inside this repository */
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

const unzip = async (path: string) => Bun.gunzipSync(await Bun.file(path).bytes())

/** A published version keeps its original file. Packing it again only proves that the source has not changed since. */
async function addToOutput(packed: string, file: string) {
  const target = join(output, file)
  if (!(await Bun.file(target).exists())) return cp(packed, target)
  if (!Bun.deepEquals(await unzip(packed), await unzip(target)))
    throw new Error(
      `The SDK has changed since ${SDK_VERSION} was published. Raise SDK_VERSION in packages/semantics/src/sdk.ts.`,
    )
}

async function pack(framework: Adapter) {
  const source = join(root, 'packages', `sdk-${framework}`)
  const { name, license, dependencies, peerDependencies } = await Bun.file(
    join(source, 'package.json'),
  ).json()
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
        // A library someone forgot to declare fails the build here instead of breaking on the user's machine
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
          license,
          type: 'module',
          exports: { '.': { import: exportsOf('mjs', 'd.mts'), require: exportsOf('cjs', 'd.cts') } },
          files: ['dist'],
          // OpenTelemetry does not support older versions
          engines: { node: '>=22.15.0' },
          dependencies: resolveCatalog(dependencies),
          peerDependencies,
        },
        null,
        2,
      ),
    )
    await Bun.write(join(staging, 'README.md'), Bun.file(join(source, 'README.md')))
    await Bun.write(join(staging, 'LICENSE'), Bun.file(join(root, 'LICENSE')))
    const packed = join(staging, sdkFile(framework))
    await $`bun pm pack --filename ${packed} --quiet`.cwd(staging).quiet()
    await addToOutput(packed, sdkFile(framework))
  } finally {
    await rm(staging, { recursive: true })
  }
}

await rm(output, { recursive: true, force: true })
await cp(published, output, { recursive: true })
await Promise.all(ADAPTERS.map(pack))
if (process.argv.includes('--keep')) await cp(output, published, { recursive: true })
console.log(`SDK ${SDK_VERSION} is ready to serve from ${output}`)
