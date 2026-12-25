import { getRuntime, type RequestLayer } from './runtime'

/** Names the Node.js community uses for functions that check permissions, and for functions that read or validate input */
const CONVENTIONS: [RegExp, RequestLayer][] = [
  [/auth|guard|permission|jwt|csrf|acl|rbac/i, 'guard'],
  [/^(?:require|ensure|verify|check|is|has|can|only|protect|restrict)(?=[A-Z_])/, 'guard'],
  [/valid|schema|parse|multer|sanitiz/i, 'pipe'],
]

/**
 * Frameworks that use the same kind of function for everything do not say which one checks permissions, so the name decides.
 * A wrong guess can be corrected with the `layers` option.
 */
export function layerOf(name: string, fallback: RequestLayer): RequestLayer {
  const declared = getRuntime()?.layers[name]
  return declared ?? CONVENTIONS.find(([pattern]) => pattern.test(name))?.[1] ?? fallback
}
