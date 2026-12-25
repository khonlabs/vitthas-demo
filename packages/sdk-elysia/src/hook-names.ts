import { checksum } from 'elysia'
import type { App, Hook, Plugin } from './app'

/** JavaScript names a function after the property it is written in, which says nothing that the kind of hook does not */
const UNNAMED = new Set([
  '',
  'anonymous',
  'handler',
  'parse',
  'transform',
  'derive',
  'mapDerive',
  'resolve',
  'mapResolve',
  'beforeHandle',
  'afterHandle',
  'mapResponse',
  'afterResponse',
  'error',
])

export const ownName = (name: string) => (UNNAMED.has(name) ? undefined : name)

/** The same number that Elysia puts on every hook of a plugin that has a name */
const checksumOf = ({ name, seed }: Plugin) => checksum(`${name}${JSON.stringify(seed)}`)

function* pluginsOf(dependencies: Record<string, Plugin[]>): Generator<Plugin> {
  for (const plugin of Object.values(dependencies).flat()) {
    yield plugin
    if (plugin.dependencies) yield* pluginsOf(plugin.dependencies)
  }
}

/** Two macros share shorter source than this by accident */
const MIN_SOURCE = 20

/** Elysia copies the hooks of a macro onto the route without saying where they come from, but the macro still has the function or its source */
function brings(macro: unknown, { fn }: Hook) {
  if (typeof macro === 'function') {
    const source = fn.toString()
    return source.length >= MIN_SOURCE && macro.toString().includes(source)
  }
  return typeof macro === 'object' && macro !== null && Object.values(macro).flat().includes(fn)
}

export type HookLabel = {
  /** The name that the app gave to the hook, or to the macro around it */
  name?: string
  /** What a `derive` or `resolve` without a name adds to the context. Known after it ran once. */
  adds?: string
  /** The plugin that brought the hook */
  module?: string
}

/** A key that came from data, such as an id, is no name for a step */
const IDENTIFIER = /^[A-Za-z_$][\w$]{0,30}$/
const MAX_KEYS = 3

/** What a hook adds to the context, such as `user, tenant` */
export const addedKeys = (value: unknown) =>
  typeof value === 'object' && value !== null
    ? Object.keys(value)
        .filter((key) => IDENTIFIER.test(key))
        .slice(0, MAX_KEYS)
        .join(', ')
    : ''

/** Most hooks in Elysia are functions without a name, so the app around them has to say what they are */
export function hookLabels(app: App) {
  const labels = new WeakMap<object, HookLabel>()

  const pluginOf = ({ checksum }: Hook) => {
    if (!checksum) return undefined
    for (const plugin of pluginsOf(app.dependencies)) if (checksumOf(plugin) === checksum) return plugin.name
    return undefined
  }
  const macroOf = (hook: Hook) => {
    const matches = Object.entries(app.extender.macro).filter(([, macro]) => brings(macro, hook))
    return matches.length === 1 ? matches[0]![0] : undefined
  }

  return (hook: Hook): HookLabel => {
    const known = labels.get(hook.fn)
    if (known) return known
    const label: HookLabel = { name: ownName(hook.fn.name) ?? macroOf(hook), module: pluginOf(hook) }
    labels.set(hook.fn, label)
    return label
  }
}
