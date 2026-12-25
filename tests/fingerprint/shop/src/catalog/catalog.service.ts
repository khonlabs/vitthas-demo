import { readFile } from 'node:fs/promises'
import { reports } from '../lib/db.js'
import { request } from '../lib/http.js'

type Category = { name: string; parent?: Category }

export class CatalogService {
  async image(name: string) {
    return readFile(`./uploads/${name}`)
  }

  async stock(url: string) {
    return request<{ sku: string }[]>(url)
  }

  async recommend(url: string) {
    const response = await fetch(url)
    return response.json()
  }

  breadcrumb(category: Category): string {
    return category.parent ? `${this.breadcrumb(category.parent)} / ${category.name}` : category.name
  }

  expiry(date: string) {
    return new Date(date).toISOString()
  }

  async bestSellers() {
    const { rows } = await reports.query('SELECT sku FROM sales ORDER BY sold DESC LIMIT 10')
    return rows
  }

  async slowMovers() {
    const { rows } = await reports.query('SELECT sku FROM sales ORDER BY sold LIMIT 10')
    return rows
  }

  search(term: string) {
    if (/[^\p{L}\s]/u.test(term)) throw new Error(`Cannot search for ${term}. Only letters are allowed.`)
    return []
  }
}
