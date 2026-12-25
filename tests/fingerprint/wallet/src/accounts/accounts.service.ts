import { ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import pg from 'pg'
import { withRetry } from '../common/retry.js'

type Account = { id: string; balance: number; profile?: { currency: string } }

@Injectable()
export class AccountsService {
  private readonly pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 })
  private readonly unreachable = new pg.Pool({
    connectionString: process.env.CLOSED_URL!.replace('http', 'postgres'),
  })

  async find(id: string): Promise<Account> {
    throw new NotFoundException(`Account ${id} not found`)
  }

  async statement(id: string) {
    const account = await this.find(id)
    return { id: account.id, entries: [] }
  }

  async deposit(amount: string) {
    const { rows } = await this.pool.query('SELECT $1::integer AS amount', [amount])
    return rows[0]
  }

  async rename(version: number, current: number, id: string) {
    throw new ConflictException(`Version mismatch for wallet ${id}: expected ${version}, got ${current}`)
  }

  currency(account: Account) {
    return account.profile!.currency
  }

  async ledger() {
    try {
      return await this.unreachable.query('SELECT 1')
    } catch (cause) {
      throw new Error(`Failed to read ledger: ${(cause as Error).message || 'connection refused'}`, { cause })
    }
  }

  async sync() {
    return withRetry(() => this.unreachable.query('SELECT 1'), 2)
  }
}
