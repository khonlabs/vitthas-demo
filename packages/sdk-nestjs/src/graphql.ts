import {
  type AnyFunction,
  chain,
  describeEntry,
  failEntry,
  NOTABLE_MS,
  safely,
  startJob,
  startStep,
  traceCall,
  wrapFunction,
} from '@vitthas/sdk'
import { METADATA } from './metadata'
import { endWithResult } from './observable'

/** The part of `GraphQLResolveInfo` that says which operation a resolver works for */
type ResolveInfo = {
  fieldName: string
  path: { prev?: unknown }
  operation: { operation: string; name?: { value: string } }
}

const isResolveInfo = (value: unknown): value is ResolveInfo =>
  typeof value === 'object' &&
  value !== null &&
  'fieldName' in value &&
  'operation' in value &&
  'path' in value

const ROOTS = ['Query', 'Mutation', 'Subscription']

/** Every operation has the same URL, so the request is known by its operation. One without a name is known by the field it asks for. */
function describeOperation({ fieldName, path, operation }: ResolveInfo) {
  if (path.prev) return
  const type = operation.operation
  const name = operation.name?.value ?? fieldName
  describeEntry(`${type} ${name}`, { 'graphql.operation.type': type, 'graphql.operation.name': name })
}

type Resolver = {
  run: AnyFunction
  handler: AnyFunction
  name: string
  /** NestJS leaves filters out for fields, unless the app asks for them. Then an error goes straight into the answer. */
  hasFilters: boolean
}

/** One step per resolver, which includes its guards and pipes, because many of them run at the same time */
export function traceResolver({ run, handler, name, hasFilters }: Resolver) {
  const type = Reflect.getMetadata(METADATA.resolver, handler)
  const isRoot = ROOTS.includes(type)
  const native = isRoot ? `@${type}` : '@ResolveField'
  return wrapFunction(run, (call, args) => {
    const step =
      // A field is resolved once for every item of a list, and most of them only read a property
      startStep({ name, layer: 'handler', native, notableMs: isRoot ? undefined : NOTABLE_MS }) ??
      startJob({ name, native })
    const info = args.findLast(isResolveInfo)
    if (info) safely(() => describeOperation(info))
    const resolve = () => (hasFilters ? call() : chain(call(), (value) => value, failEntry))
    return traceCall(step, resolve, endWithResult)
  })
}
