import { Injectable } from '@nestjs/common'
import { withRetry } from '../common/retry.js'

export class InsufficientFundsError extends Error {
  override name = 'InsufficientFundsError'
}
export class LimitError extends Error {
  override name = 'LimitError'
}

type Fee = { currency: string; amount: number }

@Injectable()
export class TransfersService {
  create(balance: number, amount: number) {
    if (amount > balance)
      throw new InsufficientFundsError(
        `Insufficient funds: balance ${balance.toFixed(2)} THB, requested ${amount.toFixed(2)} THB`,
      )
    return { amount }
  }

  schedule(balance: number, amount: number) {
    return { ...this.create(balance, amount), scheduled: true }
  }

  limit(phone: string) {
    throw new LimitError(`Daily limit exceeded for ${phone}`)
  }

  fee(currency: string): Fee {
    if (currency !== 'THB') throw new Error(`Unsupported currency: ${currency}`)
    return { currency, amount: 5 }
  }

  duplicate(key: string) {
    throw new Error(`Duplicate idempotency key "${key}"`)
  }

  async notify() {
    return withRetry(() => fetch(process.env.CLOSED_URL!), 2)
  }

  async fastestBank() {
    return Promise.any([fetch(process.env.CLOSED_URL!), fetch(process.env.CLOSED_URL!)])
  }

  latest(transfers: { at: string }[]) {
    return transfers.reduce((a, b) => (a.at > b.at ? a : b))
  }
}
