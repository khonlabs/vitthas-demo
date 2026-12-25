type Coupon = { code: string; discountRate: number }
export type Item = { sku: string; price: number; quantity: number; options?: { weight: number }[] }

const COUPONS = new Map<string, Coupon>([['WELCOME', { code: 'WELCOME', discountRate: 0.1 }]])

export class PricingService {
  applyCoupon(total: number, code: string) {
    const coupon = COUPONS.get(code) as Coupon
    return total * (1 - coupon.discountRate)
  }

  quote(items: Item[], coupon?: string) {
    const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0)
    return coupon ? this.applyCoupon(total, coupon) : total
  }

  shippingWeight(items: Item[]) {
    return items.flatMap((item) => item.options!.map((option) => option.weight)).length
  }

  installment(total: number, months: number) {
    return (total / months).toFixed(months - 13 > 0 ? months * 10 : 2)
  }
}
