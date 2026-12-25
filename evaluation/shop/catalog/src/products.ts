import { query } from '../../shared/db'

export type Product = { id: number; name: string; price: number; stock: number; category: string }

const COLUMNS = 'id, name, price::float, stock, category'
const PAGE_SIZE = 20

export class ProductsService {
  list(page: number) {
    return query<Product>(`SELECT ${COLUMNS} FROM products ORDER BY id LIMIT $1 OFFSET $2`, [
      PAGE_SIZE,
      page * PAGE_SIZE,
    ])
  }

  async find(id: number) {
    const [product] = await query<Product>(`SELECT ${COLUMNS} FROM products WHERE id = $1`, [id])
    return product
  }

  search(text: string) {
    return query<Product>(
      `SELECT ${COLUMNS} FROM products WHERE lower(name) LIKE $1 ORDER BY lower(name) LIMIT $2`,
      [`${text.toLowerCase()}%`, PAGE_SIZE],
    )
  }

  prices(ids: number[]) {
    return query<Pick<Product, 'id' | 'price'>>('SELECT id, price::float FROM products WHERE id = ANY($1)', [
      ids,
    ])
  }
}
