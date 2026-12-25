/**
 * Checks that the docs still match the code: the ER diagrams against the real schemas, the package diagram against
 * every package.json, the settings in .env.example against docker-compose.yml, and every link and page of the wiki.
 *
 *   bun run docs:check
 */
import { existsSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { schema } from '@vitthas/postgres'
import { is } from 'drizzle-orm'
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core'

const ROOT = join(import.meta.dir, '..')
const ER_DIAGRAM = join(ROOT, 'docs/design/er-diagram.md')
const ARCHITECTURE = join(ROOT, 'docs/design/architecture.md')
const CLICKHOUSE_SCHEMA = join(ROOT, 'packages/clickhouse/src/schema.generated.ts')

/** Each table is a list of `type name key`, as written in Mermaid */
type Tables = Map<string, string[]>

const PG_TYPES: Record<string, string> = {
  'timestamp with time zone': 'timestamptz',
  'double precision': 'double',
}

function postgresTables(): Tables {
  const tables = Object.values(schema).filter((value) => is(value, PgTable))
  return new Map(
    tables.map((table) => {
      const { name, columns, foreignKeys, primaryKeys } = getTableConfig(table)
      const references = new Set(foreignKeys.flatMap((key) => key.reference().columns.map((c) => c.name)))
      const composite = new Set(primaryKeys.flatMap((key) => key.columns.map((c) => c.name)))
      const lines = columns.map((column) => {
        const type = column.getSQLType()
        const suffix = column.dimensions ? '_array' : ''
        const keys = [
          (column.primary || composite.has(column.name)) && 'PK',
          references.has(column.name) && 'FK',
          column.isUnique && 'UK',
        ].filter(Boolean)
        return `${PG_TYPES[type] ?? type}${suffix} ${column.name} ${keys.join(', ')}`.trim()
      })
      return [name, lines]
    }),
  )
}

/** `SimpleAggregateFunction(sum, UInt64)` is shown as `UInt64`, other nested types only by their outer type */
const clickhouseType = (type: string) =>
  type
    .replace(/^SimpleAggregateFunction\(\w+, (.+)\)$/s, '$1')
    .replace(/^LowCardinality\((.+)\)$/s, '$1')
    .replace(/\(.*$/s, '')

async function clickhouseTables(): Promise<Tables> {
  const source = await Bun.file(CLICKHOUSE_SCHEMA).text()
  const blocks = source.matchAll(/^ {2}(\w+): \{\n(.*?)^ {2}\};/gms)
  return new Map(
    [...blocks].map(([, name, body]) => {
      const columns = body!.matchAll(/'(\w+)': "(.+)";/g)
      return [name!, [...columns].map(([, column, type]) => `${clickhouseType(type!)} ${column}`)]
    }),
  )
}

function diagramTables(markdown: string): Tables {
  const tables: Tables = new Map()
  for (const [, diagram] of markdown.matchAll(/```mermaid\nerDiagram\n(.*?)```/gs))
    for (const [, name, body] of diagram!.matchAll(/^ {2}(\w+) \{\n(.*?)^ {2}\}/gms))
      tables.set(
        name!,
        body!
          .trim()
          .split('\n')
          .map((line) => line.trim()),
      )
  return tables
}

function compareTables(actual: Tables, drawn: Tables) {
  const problems: string[] = []
  for (const name of new Set([...actual.keys(), ...drawn.keys()])) {
    const columns = actual.get(name)
    const lines = drawn.get(name)
    if (!columns) problems.push(`The ER diagram has the table ${name}, but the database does not`)
    else if (!lines) problems.push(`The ER diagram is missing the table ${name}`)
    else {
      for (const line of columns)
        if (!lines.includes(line)) problems.push(`Table ${name} in the ER diagram is missing \`${line}\``)
      for (const line of lines)
        if (!columns.includes(line)) problems.push(`Table ${name} in the ER diagram has an extra \`${line}\``)
    }
  }
  return problems
}

type Imports = Map<string, string[]>

/** The folders that each folder lists in this field of its package.json */
async function packageImports(field: 'dependencies' | 'devDependencies'): Promise<Imports> {
  const manifests = new Bun.Glob('{apps,packages}/*/package.json').scanSync(ROOT)
  const packages = await Promise.all(
    [...manifests].map(async (path) => ({
      folder: dirname(path),
      ...(await Bun.file(join(ROOT, path)).json()),
    })),
  )
  const folderOf = new Map<string, string>(packages.map(({ name, folder }) => [name, folder]))
  return new Map(
    packages.map((manifest) => [
      manifest.folder,
      Object.keys(manifest[field] ?? {}).flatMap((name) => folderOf.get(name) ?? []),
    ]),
  )
}

/** The arrows of the package diagram. One box can stand for several folders, as in `[packages/a, b]`. */
function diagramImports(markdown: string): Imports {
  const [, diagram] = /```mermaid\nflowchart TD\n(.*?)```/s.exec(markdown)!
  const foldersOf = new Map(
    [...diagram!.matchAll(/(\w+)\[(\w+)\/([^\]]+)\]/g)].map(([, id, parent, names]) => [
      id!,
      names!.split(', ').map((name) => `${parent}/${name}`),
    ]),
  )
  const arrows: Imports = new Map()
  for (const [, from, to] of diagram!.matchAll(/(\w+)(?:\[[^\]]+\])? --> (\w+)/g))
    for (const folder of foldersOf.get(from!) ?? [from!])
      arrows.set(folder, [...(arrows.get(folder) ?? []), ...(foldersOf.get(to!) ?? [to!])])
  return arrows
}

/** Test helpers and scripts don't ship, so they may use any package */
const UNRESTRICTED = 'packages/testing'

async function checkPackages(drawn: Imports) {
  const [shipped, development] = await Promise.all([
    packageImports('dependencies'),
    packageImports('devDependencies'),
  ])
  const reaches = (from: string, to: string): boolean =>
    (drawn.get(from) ?? []).some((next) => next === to || reaches(next, to))
  return [...shipped]
    .filter(([folder]) => folder !== UNRESTRICTED)
    .flatMap(([folder, imports]) => [
      ...imports
        .filter((to) => !reaches(folder, to))
        .map((to) => `${folder} depends on ${to}, which the diagram in architecture.md does not allow`),
      ...(drawn.get(folder) ?? [])
        // The adapters bundle the core of the SDK, so it is only a development dependency
        .filter((to) => !imports.includes(to) && !development.get(folder)!.includes(to))
        .map((to) => `architecture.md has an arrow from ${folder} to ${to}, which is not a dependency`),
    ])
}

const LINK = /\]\((?!https?:|mailto:|#)([^)#\s]+)(?:#[^)]*)?\)/g

/** Internal links of a page. Code is removed first, because examples in code are not links. */
const linksOf = (markdown: string) =>
  [...markdown.replace(/```.*?```/gs, '').matchAll(LINK)].map(([, target]) => target!)

async function checkLinks() {
  const files = ['*.md', 'docs/**/*.md'].flatMap((pattern) => [
    ...new Bun.Glob(pattern).scanSync({ cwd: ROOT, absolute: true }),
  ])
  const problems: string[] = []
  const linked = new Set<string>()
  for (const file of files) {
    for (const target of linksOf(await Bun.file(file).text())) {
      const path = resolve(dirname(file), target)
      if (existsSync(path)) linked.add(path)
      else problems.push(`${relative(ROOT, file)} links to ${target}, which does not exist`)
    }
  }
  // A page nobody links to is knowledge nobody can find
  for (const file of files)
    if (file.includes('/docs/') && !linked.has(file))
      problems.push(`No page links to ${relative(ROOT, file)}. Add it to docs/wiki/index.md`)
  return problems
}

const namesIn = (text: string, pattern: RegExp) =>
  new Set([...text.matchAll(pattern)].map(([, name]) => name!))

/** People read .env.example to learn what they can set, so it lists exactly the variables of docker-compose.yml */
async function checkSettings() {
  const used = namesIn(await Bun.file(join(ROOT, 'docker-compose.yml')).text(), /\$\{(\w+)/g)
  const listed = namesIn(await Bun.file(join(ROOT, '.env.example')).text(), /^# ([A-Z_]+)=/gm)
  return [
    ...[...used].filter((name) => !listed.has(name)).map((name) => `.env.example is missing ${name}`),
    ...[...listed]
      .filter((name) => !used.has(name))
      .map((name) => `.env.example has ${name}, but docker-compose.yml does not use it`),
  ]
}

const actual = new Map([...postgresTables(), ...(await clickhouseTables())])
const problems = [
  ...compareTables(actual, diagramTables(await Bun.file(ER_DIAGRAM).text())),
  ...(await checkSettings()),
  ...(await checkPackages(diagramImports(await Bun.file(ARCHITECTURE).text()))),
  ...(await checkLinks()),
]
if (problems.length > 0) {
  console.error(problems.map((problem) => `- ${problem}`).join('\n'))
  process.exit(1)
}
console.log(`The docs match the code. Checked ${actual.size} tables and every setting and link.`)
