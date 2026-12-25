import { Pool } from 'pg'

export type NewOrder = { customerId: number; items: { productId: number; quantity: number }[] }

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 })

/** Reads one row by primary key. */
export class ProductsService {
  async find(id: number) {
    const { rows } = await pool.query('SELECT id, name, price, stock FROM products WHERE id = $1', [id])
    return rows[0]
  }
}

export class OrdersService {
  /** Combines four queries like a typical detail page. */
  async find(id: number) {
    const { rows: orders } = await pool.query('SELECT * FROM orders WHERE id = $1', [id])
    const order = orders[0]
    const { rows: customers } = await pool.query('SELECT id, name FROM customers WHERE id = $1', [
      order.customer_id,
    ])
    const { rows: items } = await pool.query('SELECT * FROM order_items WHERE order_id = $1', [id])
    const { rows: products } = await pool.query('SELECT id, name, price FROM products WHERE id = ANY($1)', [
      items.map((item) => item.product_id),
    ])
    const names = new Map(products.map((product) => [product.id, product.name]))
    return {
      ...order,
      customer: customers[0],
      items: items.map((item) => ({ ...item, name: names.get(item.product_id) })),
    }
  }

  /** Writes in one transaction. */
  async create({ customerId, items }: NewOrder) {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const { rows: products } = await client.query('SELECT id, price FROM products WHERE id = ANY($1)', [
        items.map((item) => item.productId),
      ])
      const prices = new Map(products.map((product) => [product.id, Number(product.price)]))
      const total = items.reduce((sum, item) => sum + prices.get(item.productId)! * item.quantity, 0)
      const { rows } = await client.query(
        'INSERT INTO orders (customer_id, total) VALUES ($1, $2) RETURNING id',
        [customerId, total],
      )
      await client.query(
        'INSERT INTO order_items (order_id, product_id, quantity) SELECT $1, * FROM unnest($2::int[], $3::int[])',
        [rows[0].id, items.map((item) => item.productId), items.map((item) => item.quantity)],
      )
      await client.query('COMMIT')
      return { id: rows[0].id, total }
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  }
}
