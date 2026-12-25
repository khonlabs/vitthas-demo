import { createRequire } from 'node:module'

/**
 * A file of a NestJS package that not every app installs, such as `@nestjs/microservices`.
 * It has to be the copy that NestJS itself loads, so it is looked up from where `@nestjs/core` is.
 */
export function loadOptional<T>(path: string): T | undefined {
  try {
    const core = createRequire(import.meta.url).resolve('@nestjs/core')
    return createRequire(core)(path) as T
  } catch {
    return undefined
  }
}
