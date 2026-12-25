import { query } from '../lib/db.js'
import { request } from '../lib/http.js'
import { invariant } from '../lib/invariant.js'
import { type Item, PricingService } from './pricing.service.js'

export class OrderNotFoundError extends Error {
  override name = 'OrderNotFoundError'
}
export class OutOfStockError extends Error {
  override name = 'OutOfStockError'
}

export type Cart = { id: string; owner?: string; status?: string; items: Item[]; coupon?: string }

export class OrdersService {
  constructor(private readonly pricing = new PricingService()) {}

  async find(id: string) {
    const [order] = await query<{ id: string }>('SELECT id FROM corpus_shop.orders WHERE id = $1', [id])
    if (!order) throw new OrderNotFoundError(`Order ${id} not found`)
    return order
  }

  async cancel(id: string) {
    const order = await this.find(id)
    return { ...order, status: 'cancelled' }
  }

  async create(cart: Cart) {
    invariant(cart.owner, 'Cart must have an owner')
    invariant(cart.status !== 'closed', 'Cart is already closed')
    const total = this.pricing.quote(cart.items, cart.coupon)
    this.reserve(cart.items)
    await query('INSERT INTO corpus_shop.orders (id, total) VALUES ($1, $2)', [cart.id, Math.round(total)])
    return { id: cart.id, total }
  }

  preview(cart: Cart) {
    return { total: this.pricing.quote(cart.items, cart.coupon) }
  }

  shipping(cart: Cart) {
    return { weight: this.pricing.shippingWeight(cart.items) }
  }

  installment(total: number, months: number) {
    return { perMonth: this.pricing.installment(total, months) }
  }

  private reserve(items: Item[]) {
    for (const { sku, quantity } of items)
      if (quantity > 10)
        throw new OutOfStockError(
          `Insufficient stock for ${sku}: requested ${quantity}, available ${quantity % 7}`,
        )
  }

  async track(url: string) {
    return request(url)
  }

  async merge(from: Cart, into: Cart) {
    invariant(from.owner === into.owner)
    return { ...into, items: [...into.items, ...from.items] }
  }

  async archive(cart: Cart) {
    invariant(cart.items.length === 0)
    return { archived: cart.id }
  }
}
