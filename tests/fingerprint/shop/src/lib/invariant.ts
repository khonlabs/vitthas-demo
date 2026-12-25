export class InvariantError extends Error {
  override name = 'InvariantError'
}

export function invariant(condition: unknown, message = 'Invariant failed'): asserts condition {
  if (!condition) throw new InvariantError(message)
}
