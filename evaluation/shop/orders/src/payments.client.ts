import { Injectable } from '@nestjs/common'
import { requestJson } from '../../shared/http'
import { log } from '../../shared/log'

@Injectable()
export class PaymentsClient {
  async charge(amount: number) {
    log.info('charging payment', { amount })
    const charge = await requestJson<{ id: string }>(`${process.env.PAYMENTS_URL}/charges`, {
      method: 'POST',
      body: { amount, currency: 'THB' },
    })
    log.info('payment accepted', { chargeId: charge.id })
    return charge
  }
}
