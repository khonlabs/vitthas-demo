/** A Map that remembers only a fixed number of recent entries, so memory stays constant however long it runs */
export class RecentMap<Value> {
  readonly #entries = new Map<string, Value>()

  constructor(private readonly limit: number) {}

  get(key: string) {
    return this.#entries.get(key)
  }

  set(key: string, value: Value) {
    // Delete first so a recently used entry moves to the end and the first one is always the oldest
    this.#entries.delete(key)
    this.#entries.set(key, value)
    if (this.#entries.size > this.limit) this.#entries.delete(this.#entries.keys().next().value!)
  }

  delete(key: string) {
    this.#entries.delete(key)
  }
}
