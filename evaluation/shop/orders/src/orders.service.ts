import { Injectable } from '@nestjs/common'
import { query } from '../../shared/db'
import { log } from '../../shared/log'
import { CatalogClient } from './catalog.client'
import { PaymentsClient } from './payments.client'

export type NewOrder = { items: { productId: number; quantity: number }[]; coupon?: string }

type Order = { id: number; customer_id: number; total: number; status: string; created_at: Date }
type Item = { order_id: number; product_id: number; quantity: number }
type Coupon = { code: string; discount: number; expires_at: Date }

@Injectable()
export class OrdersService {
  constructor(
    private readonly catalog: CatalogClient,
    private readonly payments: PaymentsClient,
  ) {}

  async list(customerId: number) {
    const orders = await query<Order>(
      'SELECT id, total::float, status, created_at FROM orders WHERE customer_id = $1 ORDER BY id DESC LIMIT 30',
      [customerId],
    )
    return orders
  }

  async find(customerId: number, id: number) {
    const [order] = await query<Order>(
      'SELECT id, total::float, status, created_at FROM orders WHERE id = $1 AND customer_id = $2',
      [id, customerId],
    )
    if (!order) return undefined
    const items = await query<Item>('SELECT product_id, quantity FROM order_items WHERE order_id = $1', [id])
    return { ...order, items }
  }

  async create(customerId: number, { items, coupon }: NewOrder) {
    const prices = await this.catalog.prices(items.map((item) => item.productId))
    const subtotal = items.reduce((sum, item) => sum + (prices.get(item.productId) ?? 0) * item.quantity, 0)
    const total = subtotal - (await this.discountOf(subtotal, coupon))
    const charge = await this.payments.charge(total)
    const [order] = await query<{ id: number }>(
      "INSERT INTO orders (customer_id, total, status, charge_id) VALUES ($1, $2, 'paid', $3) RETURNING id",
      [customerId, total, charge.id],
    )
    await query(
      'INSERT INTO order_items (order_id, product_id, quantity) SELECT $1, * FROM unnest($2::int[], $3::int[])',
      [order!.id, items.map((item) => item.productId), items.map((item) => item.quantity)],
    )
    log.info('order created', { orderId: order!.id, total })
    return { id: order!.id, total }
  }

  private async discountOf(subtotal: number, code: string | undefined) {
    if (!code) return 0
    const [coupon] = await query<Coupon>('SELECT code, discount::float FROM coupons WHERE code = $1 AND expires_at > now()', [
      code,
    ])
    return coupon ? subtotal * coupon.discount : 0
  }
}
