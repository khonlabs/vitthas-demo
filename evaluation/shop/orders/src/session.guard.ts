import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common'
import { query } from '../../shared/db'

@Injectable()
export class SessionGuard implements CanActivate {
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest()
    const token = request.headers.authorization?.replace('Bearer ', '')
    if (!token) return false
    const [session] = await query<{ customer_id: number }>('SELECT customer_id FROM sessions WHERE token = $1', [
      token,
    ])
    request.customerId = session?.customer_id
    return session !== undefined
  }
}
