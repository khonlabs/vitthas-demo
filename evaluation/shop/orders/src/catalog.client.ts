import { Injectable } from '@nestjs/common'
import { requestJson } from '../../shared/http'

type Price = { id: number; price: number }

@Injectable()
export class CatalogClient {
  async prices(ids: number[]) {
    const prices = await requestJson<Price[]>(`${process.env.CATALOG_URL}/prices?ids=${ids.join(',')}`)
    return new Map(prices.map(({ id, price }) => [id, price]))
  }
}
