import { Injectable } from '@nestjs/common'
import { HttpClient } from './http.client.js'

@Injectable()
export class RatesClient {
  private readonly http = new HttpClient()

  async today(status: string) {
    const rates = await this.http.get(`/${status}`)
    return { rates }
  }
}

@Injectable()
export class KycClient {
  private readonly http = new HttpClient()

  async check(status: string) {
    const result = await this.http.get(`/${status}`)
    return { passed: result === 'ok' }
  }
}
