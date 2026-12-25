/** Map ที่จำแค่รายการล่าสุดตามจำนวนที่กำหนด หน่วยความจำจึงคงที่ไม่ว่าจะเปิดไว้นานเท่าไร */
export class RecentMap<Value> {
  readonly #entries = new Map<string, Value>()

  constructor(private readonly limit: number) {}

  get(key: string) {
    return this.#entries.get(key)
  }

  set(key: string, value: Value) {
    // ลบก่อนเพื่อให้รายการที่เพิ่งใช้ไปต่อท้าย ตัวแรกจึงเก่าที่สุดเสมอ
    this.#entries.delete(key)
    this.#entries.set(key, value)
    if (this.#entries.size > this.limit) this.#entries.delete(this.#entries.keys().next().value!)
  }

  delete(key: string) {
    this.#entries.delete(key)
  }
}
