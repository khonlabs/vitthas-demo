import { query } from '../lib/db.js'

export class SubscriptionError extends Error {
  override name = 'SubscriptionError'
}

export class UsersRepository {
  async create(email: string) {
    const [user] = await query('INSERT INTO corpus_shop.users (email) VALUES ($1) RETURNING id', [email])
    return user
  }

  async find(id: string) {
    const [user] = await query('SELECT id, email FROM corpus_shop.users WHERE id = $1', [id])
    return user
  }

  async coupons(id: string) {
    return query('SELECT code FROM corpus_shop.coupon_usages WHERE user_id = $1', [id])
  }

  requireSubscription(username: string) {
    throw new SubscriptionError(`User "${username}" has no active subscription`)
  }

  settings(raw: string) {
    return JSON.parse(raw) as Record<string, unknown>
  }
}
